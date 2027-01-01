// The editor: people sign in with GitHub, write, review and approve. Visitors of the app never reach this.
// The rules for publishing are in the database (migrations/). This file checks who is asking and the shape of what they send.
import page from './page.html';
import peaks from './peaks.txt';
import saysOpen from '../tools/open.js';
import { ready, account, start, finish, leave, find } from './signin.js';

const LANGS = ['it', 'en', 'fr', 'es', 'de', 'sv'];
const LICENCES = ['Not checked', 'Facts only, own words', 'ODbL 1.0', 'Creative Commons', 'Written permission'];
class No extends Error { constructor(status, text) { super(text); this.status = status; } }
const need = (ok, text, status = 400) => { if (!ok) throw new No(status, text); };
const short = (v, n, what) => { need(v === undefined || v === null || typeof v === 'string' && v.length <= n, `${what} is too long or not a text`); return (v || '').trim(); };
const day = (v, what) => { need(/^\d{4}-\d\d-\d\d$/.test(v || '') && new Date(v).toISOString().slice(0, 10) === v, `${what} is not a date`); return v; };
const web = (v, what) => { let u; try { u = new URL(v); } catch (e) { u = null; } need(u && /^https?:$/.test(u.protocol) && v.length < 600 && !/[\s;]/.test(v), `${what} is not a web address`); return v; };
const now = () => new Date().toISOString();

// Who is asking. The owner is the GitHub account that owns the repository; the owner adds everybody else. Without the GitHub settings nobody gets in.
const person = (id, db) => db.prepare('SELECT id, role, active FROM editor WHERE github = ?').bind(id).first();
async function who(req, env) {
  need(ready(env), 'The sign-in is not set up yet.', 403);
  const id = await account(req, env); need(id, 'Your sign-in has ended. Reload the page.', 401);
  const me = await person(id, env.DB); need(me && me.active, 'The owner has not added you as an editor.', 403); return me;
}

const TEXT = { text: ['article'], limit: ['type', 'checked', 'review_by', 'park_url', 'confidence', 'last_known', 'applies'], activity: ['type', 'season', 'checked'], note: [] };
const FACTS = { trail: { ref: 's', name: 's', start: 's', end: 's', difficulty: 's', length_km: 'n', ascent_m: 'n', time_forward: 's', reach: 's' }, hut: { name: 's', distance_km: 'n' } };
function shape(kind, b, old) {
  need(b && typeof b === 'object', 'Nothing to save');
  if (FACTS[kind]) {   // trails and huts come from OpenStreetMap: their identity stays, single facts can be corrected
    need(old, 'Trails and huts are added from OpenStreetMap, not here'); const out = { ...old };
    for (const [k, t] of Object.entries(FACTS[kind])) if (k in b) { if (t === 's') out[k] = short(b[k], 200, k) || null; else { need(b[k] === null || typeof b[k] === 'number' && b[k] >= 0 && b[k] < 10000, `${k} is not a number`); out[k] = b[k]; } }
    need(out.name || out.ref, 'It needs a name'); need(kind !== 'trail' || ['summit', 'near'].includes(out.reach) || out.reach === old.reach, 'reach is not known'); return out;
  }
  const out = { text: {} }; for (const l of LANGS) { const t = short(b.text && b.text[l], 900, `The text in ${l}`); if (t) out.text[l] = t; }
  need(out.text.it, 'The Italian text is missing');
  need(!Object.values(out.text).some(saysOpen), 'A text must not say that a trail or hut is open');
  for (const k of TEXT[kind]) {
    const v = b[k];
    if (k === 'applies') { need(Array.isArray(v) && v.length && v.length < 100, 'Choose at least one peak or trail'); out.applies = v.map(a => { need(known(a.peak) && (a.trail === null || Number.isInteger(a.trail)), 'Unknown peak or trail'); return { peak: a.peak, trail: a.trail }; }); }
    else if (k === 'last_known') { if (v) out.last_known = { from: day(v.from, 'The first day'), to: day(v.to, 'The last day') }; }
    else if (k === 'checked' || k === 'review_by') out[k] = day(v, k === 'checked' ? 'The date it was checked' : 'The date to check it again');
    else if (k === 'park_url' || k === 'article') { if (v || k === 'park_url') { out[k] = web(v, k === 'article' ? 'The article' : 'The park link'); need(v.startsWith('https://'), 'The link must start with https'); } }
    else if (k === 'season') { need(!v || ['all year, booking required', 'spring, autumn', 'winter'].includes(v), 'Unknown season'); out.season = v || null; }
    else { const t = short(v, 300, k); if (t) out[k] = t; }
  }
  if (kind === 'limit') { need(out.review_by > out.checked, 'The date to check it again must be after the date it was checked'); need(out.checked <= now().slice(0, 10), 'The date it was checked is in the future'); }
  return out;
}
const known = id => /^n\d+$/.test(id || '') && peaks.includes(`\n${id}\t`);
const line = id => { const i = peaks.indexOf(`\n${id}\t`) + 1, p = peaks.slice(i, peaks.indexOf('\n', i)).split('\t'); return { id: p[0], name: p[1], height: +p[2] }; };

const ASK = {
  async 'GET all'(q, db, me) {
    const r = await db.batch([
      db.prepare('SELECT * FROM item'), db.prepare('SELECT id, name, height_m FROM peak'), db.prepare('SELECT * FROM source'),
      db.prepare('SELECT id, item, body, author, at, note FROM version WHERE id IN (SELECT max(id) FROM version GROUP BY item) OR id IN (SELECT id FROM live)'),
      db.prepare('SELECT version, url FROM version_source ORDER BY version, pos'), db.prepare('SELECT id, item, decision FROM live'), db.prepare('SELECT version, decision, lang, reviewer, at, note FROM review ORDER BY id'),
      db.prepare(me.role === 'owner' ? "SELECT id, login, role, active FROM editor WHERE role <> 'import'" : 'SELECT id, role, active FROM editor WHERE id = ?1').bind(...(me.role === 'owner' ? [] : [me.id]))
    ]);
    const [items, peak, sources, versions, version_sources, live, reviews, people] = r.map(x => x.results); return { me, items, peak, sources, versions, version_sources, live, reviews, people };
  },
  async 'GET history'(q, db) { const r = await db.batch([db.prepare('SELECT id, body, author, at, note FROM version WHERE item = ? ORDER BY id DESC LIMIT 50').bind(q.item || ''), db.prepare('SELECT r.version, r.decision, r.lang, r.reviewer, r.at, r.note FROM review r JOIN version v ON v.id = r.version WHERE v.item = ? ORDER BY r.id DESC LIMIT 100').bind(q.item || '')]); return { versions: r[0].results, reviews: r[1].results }; },
  async 'GET peaks'(q) { const t = short(q.q, 60, 'The search'); if (t.length < 2) return []; const out = [], re = new RegExp('\\n(n\\d+)\\t([^\\t\\n]*' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[^\\t\\n]*)\\t(\\d+)', 'gi'); let m; while (out.length < 15 && (m = re.exec(peaks))) { out.push({ id: m[1], name: m[2], height: +m[3] }); re.lastIndex = m.index + 1; } return out; },
  // Saves a new version. It changes nothing in the app until an approver approves it.
  async 'POST version'(q, db, me) {
    const todo = []; let item = q.item ? await db.prepare('SELECT * FROM item WHERE id = ?').bind(String(q.item)).first() : null, last = null;
    if (q.item) { need(item, 'This item does not exist', 404); last = await db.prepare('SELECT id, body FROM version WHERE item = ? ORDER BY id DESC LIMIT 1').bind(item.id).first(); need(last && last.id === q.base, 'Someone else has saved this in the meantime. Reload the page and look at their version first.', 409); }
    else {
      need(['text', 'limit', 'activity'].includes(q.kind), 'This kind cannot be added here'); need(q.kind === 'limit' || known(q.peak), 'Choose a peak');
      const id = q.kind === 'text' ? `text-${q.peak}` : `${q.kind}-${crypto.randomUUID().slice(0, 8)}`; need(!await db.prepare('SELECT 1 FROM item WHERE id = ?').bind(id).first(), 'This peak already has a description', 409);
      item = { id, kind: q.kind, peak: q.kind === 'limit' ? null : q.peak }; const s = await db.prepare('SELECT coalesce(max(sort), 0) + 1 AS n FROM item WHERE kind = ?').bind(q.kind).first();
      if (item.peak) { const p = line(item.peak); todo.push(db.prepare('INSERT INTO peak (id, name, height_m) VALUES (?, ?, ?) ON CONFLICT DO NOTHING').bind(p.id, p.name, p.height)); }
      todo.push(db.prepare('INSERT INTO item (id, kind, peak, sort) VALUES (?, ?, ?, ?)').bind(item.id, item.kind, item.peak, s.n));
    }
    const body = shape(item.kind, q.body, last && JSON.parse(last.body));
    for (const a of body.applies || []) { const p = line(a.peak); todo.push(db.prepare('INSERT INTO peak (id, name, height_m) VALUES (?, ?, ?) ON CONFLICT DO NOTHING').bind(p.id, p.name, p.height)); }
    need(Array.isArray(q.sources) && q.sources.length && q.sources.length <= 10, 'It needs at least one source'); const urls = new Set();
    for (const s of q.sources) { web(s.url, 'A source'); need(LICENCES.includes(s.licence), 'Choose a licence for each source'); need(!urls.has(s.url), 'A source is listed twice'); urls.add(s.url); todo.push(db.prepare('INSERT INTO source (url, licence) VALUES (?1, ?2) ON CONFLICT (url) DO UPDATE SET licence = ?2 WHERE licence <> ?2').bind(s.url, s.licence)); }
    need(item.kind !== 'limit' || q.sources[0].url.startsWith('https://'), 'The first source of an access limit must start with https');
    // The number is fixed here, so two people saving at once cannot both succeed.
    const id = (await db.prepare('SELECT coalesce(max(id), 0) + 1 AS n FROM version').first()).n;
    todo.push(db.prepare('INSERT INTO version (id, item, body, author, at, note) VALUES (?, ?, ?, ?, ?, ?)').bind(id, item.id, JSON.stringify(body), me.id, now(), short(q.note, 500, 'The note') || null));
    q.sources.forEach((s, i) => todo.push(db.prepare('INSERT INTO version_source (version, url, pos) VALUES (?, ?, ?)').bind(id, s.url, i)));
    await db.batch(todo); return { item: item.id, version: id };
  },
  async 'POST review'(q, db, me) {
    need(['approved', 'rejected', 'withdrawn', 'language checked'].includes(q.decision) && Number.isInteger(q.version), 'Unknown decision');
    if (q.decision === 'withdrawn') need(await db.prepare('SELECT 1 FROM live WHERE id = ?').bind(q.version).first(), 'This version is not in the app');
    if (q.decision === 'rejected') need(!await db.prepare('SELECT 1 FROM live WHERE id = ?').bind(q.version).first(), 'This version is in the app. Withdraw it instead.');
    await db.prepare('INSERT INTO review (version, decision, lang, reviewer, at, note) VALUES (?, ?, ?, ?, ?, ?)').bind(q.version, q.decision, q.decision === 'language checked' ? String(q.lang) : null, me.id, now(), short(q.note, 500, 'The note') || null).run(); return { done: true };
  },
  async 'POST person'(q, db, me, env) {
    need(me.role === 'owner', 'Only the owner manages people', 403); need(['owner', 'approver', 'editor'].includes(q.role), 'Unknown role');
    if (q.id) { need(q.id !== me.id, 'You cannot change your own role'); const r = await db.prepare("UPDATE editor SET role = ?, active = ? WHERE id = ? AND role <> 'import'").bind(q.role, q.active ? 1 : 0, String(q.id)).run(); need(r.meta.changes, 'Unknown person', 404); return { done: true }; }
    const login = short(q.login, 40, 'The GitHub name').replace(/^@/, ''); need(/^[a-z\d](?:[a-z\d-]*[a-z\d])?$/i.test(login), 'This is not a GitHub name');
    let u; try { u = await find(login, env); } catch (e) { console.error(e.message); throw new No(503, 'GitHub did not answer. Try again in a few minutes.'); } need(u, 'GitHub has no person with this name', 404);
    need(!await person(u.id, db), 'This person is already in the list', 409);
    await db.prepare('INSERT INTO editor (id, github, login, role) VALUES (?, ?, ?, ?)').bind('editor-' + crypto.randomUUID().slice(0, 6), u.id, u.login, q.role).run(); return { done: true };
  }
};
const HEAD = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY' };
const html = (t, csp, status = 200) => new Response(t, { status, headers: { ...HEAD, 'content-type': 'text/html; charset=utf-8', 'content-security-policy': `default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; ${csp}` } });
const safe = t => t.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const door = (text, link, status) => html(`<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mountain-AI editor</title><link rel="icon" href="data:,"><style>body{margin:0;min-height:100vh;display:grid;place-content:center;justify-items:start;gap:14px;padding:24px;box-sizing:border-box;color:#2F352C;font:17px/1.45 system-ui,'Segoe UI',sans-serif}h1{margin:0;color:#105A61;font-size:28px}p{margin:0;max-width:34em}a{padding:12px 20px;border-radius:4px;background:#105A61;color:#fff;font-weight:600;text-decoration:none}a:focus-visible{outline:3px solid #105A61;outline-offset:2px}</style><h1>Mountain-AI editor</h1><p>${safe(text)}</p>${link ? `<a href="${link[0]}">${link[1]}</a>` : ''}</html>`, '', status);
const IN = ['/login', 'Sign in with GitHub'];
async function visit(req, url, env) {
  need(req.method === 'GET', 'Not found', 404);
  if (!ready(env)) return door('The sign-in is not set up yet. Nobody can get in until it is.', null, 403);
  if (url.pathname === '/login') return start(url, env);
  if (url.pathname === '/leave') return leave();
  if (url.pathname === '/callback') {
    const u = await finish(req, url, env); if (u.error) return door(u.error, IN, 403);
    if (u.id === +env.OWNER_ID) await env.DB.prepare("INSERT INTO editor (id, github, login, role, active) VALUES ('owner', ?1, ?2, 'owner', 1) ON CONFLICT (id) DO UPDATE SET github = ?1, login = ?2").bind(u.id, u.login).run();
    const me = await person(u.id, env.DB); return me && me.active ? u.done : door(`You are signed in to GitHub as ${u.login}, but the owner has not added you as an editor.`, ['/login', 'Try again'], 403);
  }
  need(url.pathname === '/', 'Not found', 404); const id = await account(req, env), me = id && await person(id, env.DB);
  if (!me || !me.active) return door('This page is for the people who write and check the texts of the app.', IN, 401);
  const n = crypto.randomUUID(); return html(page.replace('<script>', `<script nonce="${n}">`), `script-src 'nonce-${n}'; connect-src 'self'`);
}
const reply = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { ...HEAD, 'content-type': 'application/json' } });
export default {
  async fetch(req, env) {
    const url = new URL(req.url), api = url.pathname.match(/^\/api\/(\w+)$/);
    try {
      if (!api) return await visit(req, url, env);
      const me = await who(req, env);
      const f = ASK[`${req.method} ${api[1]}`]; need(f, 'Not found', 404);
      if (req.method === 'POST') { need(req.headers.get('origin') === url.origin && /^application\/json/.test(req.headers.get('content-type') || ''), 'This request did not come from the editor page', 403); const t = await req.text(); need(t.length < 60000, 'Too much text'); let q; try { q = JSON.parse(t); } catch (e) { q = null; } need(q && typeof q === 'object', 'Not readable'); return reply(await f(q, env.DB, me, env)); }
      return reply(await f(Object.fromEntries(url.searchParams), env.DB, me));
    } catch (e) {
      if (e instanceof No) return reply({ error: e.message }, e.status);
      const rule = String(e && e.message).match(/(?:D1_ERROR: )?(.*?): SQLITE_CONSTRAINT/); if (rule) return reply({ error: /UNIQUE|FOREIGN|CHECK/.test(rule[1]) ? 'The database refused this: it already exists, or something is missing.' : rule[1] }, 409);
      console.error(e); return reply({ error: 'Something went wrong. Nothing was saved.' }, 500);
    }
  }
};
