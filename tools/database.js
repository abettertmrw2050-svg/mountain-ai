// The database as files: the full backup, the content the app shows, and the way back.
//   node tools/database.js restore                 prints SQL that fills an empty database from data/backup.json
//   node tools/database.js save dump.json          turns a dump of the database into data/backup.json and data/content.json
//   node tools/database.js query                   prints the SQL that makes that dump
const fs = require('fs'), path = require('path'), R = path.join(__dirname, '..');
const TABLES = { editor: ['id', 'role', 'active'], source: ['url', 'licence', 'credit'], peak: ['id', 'name', 'height_m'], item: ['id', 'kind', 'peak', 'sort'], version: ['id', 'item', 'body', 'author', 'at', 'note'], version_source: ['version', 'url', 'pos'], review: ['id', 'version', 'decision', 'lang', 'reviewer', 'at', 'note'] };
const KEY = { source: 'url', version_source: 'version, pos' };
// Emails stay in the database: the backup is public.
const query = () => Object.entries(TABLES).map(([t, c]) => `SELECT ${c.join(', ')} FROM ${t} ORDER BY ${KEY[t] || 'id'};`).concat('SELECT id FROM live ORDER BY id;').join(' ');
const q = v => v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`;
function restore(b) {
  const row = (t, x) => `INSERT INTO ${t} (${TABLES[t].join(', ')}) VALUES (${TABLES[t].map(c => q(x[c])).join(', ')});`, out = [];
  // Everyone counts as active and as an approver while the history is written back, then gets the saved role again.
  for (const e of b.editor) out.push(row('editor', { ...e, active: 1, role: e.role === 'import' ? 'import' : 'owner' }));
  for (const t of ['source', 'peak', 'item']) for (const x of b[t]) out.push(row(t, x));
  // Versions and reviews go back in the order they happened, by number, so that every rule is checked again.
  const sources = new Map(b.version.map(v => [v.id, []])), wait = [...b.version].sort((x, y) => x.id - y.id); b.version_source.forEach(x => sources.get(x.version).push(x));
  const upTo = n => { while (wait.length && wait[0].id <= n) { const v = wait.shift(); out.push(row('version', v), ...sources.get(v.id).map(x => row('version_source', x))); } };
  for (const r of [...b.review].sort((x, y) => x.id - y.id)) { upTo(r.version); out.push(row('review', r)); }
  upTo(Infinity);
  for (const e of b.editor) out.push(`UPDATE editor SET role = ${q(e.role)}, active = ${e.active} WHERE id = ${q(e.id)};`);
  return out.join('\n') + '\n';
}
function content(b, live) {
  const on = new Set(live.map(x => x.id)), licence = new Map(b.source.map(s => [s.url, s.licence])), item = new Map(b.item.map(i => [i.id, i])), peaks = new Set();
  const items = b.version.filter(v => on.has(v.id)).map(v => {
    const i = item.get(v.item), rs = b.review.filter(r => r.version === v.id), body = JSON.parse(v.body); if (i.peak) peaks.add(i.peak); (body.applies || []).forEach(a => peaks.add(a.peak));
    return { id: i.id, kind: i.kind, peak: i.peak, sort: i.sort, version: v.id, reviewed: rs.some(r => r.decision === 'approved'), languages_checked: [...new Set(rs.filter(r => r.lang).map(r => r.lang))].sort(), body, sources: b.version_source.filter(s => s.version === v.id).sort((x, y) => x.pos - y.pos).map(s => ({ url: s.url, licence: licence.get(s.url) })) };
  }).sort((x, y) => x.kind < y.kind ? -1 : x.kind > y.kind ? 1 : x.sort - y.sort || (x.id < y.id ? -1 : 1));
  return { peaks: b.peak.filter(p => peaks.has(p.id)), items };
}
const write = (f, d) => fs.writeFileSync(path.join(R, 'data', f), JSON.stringify(d, null, 1) + '\n');
const read = dump => { const names = Object.keys(TABLES); return { backup: Object.fromEntries(names.map((t, i) => [t, dump[i].results])), live: dump[names.length].results }; };
function save(dump) { const { backup, live } = read(dump); write('backup.json', backup); write('content.json', content(backup, live)); }
module.exports = { restore, content, query, read, save, TABLES };
if (require.main === module) {
  const [, , what, f] = process.argv, load = f => JSON.parse(fs.readFileSync(f, 'utf8'));
  if (what === 'restore') process.stdout.write(restore(load(path.join(R, 'data/backup.json')))); else if (what === 'query') process.stdout.write(query()); else if (what === 'save') save(load(f)); else { console.error('restore, save or query'); process.exit(1); }
}
