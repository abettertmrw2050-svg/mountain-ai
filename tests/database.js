// The publishing rules of the database, and the way back from the backup. Uses the SQLite inside Node, the same engine as Cloudflare D1.
const { DatabaseSync } = require('node:sqlite'), fs = require('fs'), path = require('path'), R = path.join(__dirname, '..'), D = require('../tools/database.js');
const file = f => fs.readFileSync(path.join(R, f), 'utf8'), backup = JSON.parse(file('data/backup.json')); let bad = 0;
const say = (ok, t) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', t); };
const fresh = () => { const db = new DatabaseSync(':memory:'); db.exec('PRAGMA foreign_keys = ON'); for (const m of fs.readdirSync(path.join(R, 'editor/migrations')).sort()) db.exec(file('editor/migrations/' + m)); return db; };
const dump = db => D.query().split(';').filter(x => x.trim()).map(s => db.prepare(s).all().map(x => ({ ...x }))), names = Object.keys(D.TABLES);
const back = db => { const d = dump(db); return [Object.fromEntries(names.map((t, i) => [t, d[i]])), d[names.length]]; };

const db = fresh(); db.exec(D.restore(backup)); const [again, live] = back(db);
say(JSON.stringify(again) === JSON.stringify(backup), 'a restore from the backup gives back every table exactly');
say(JSON.stringify(D.content(again, live)) === JSON.stringify(JSON.parse(file('data/content.json'))), 'and the same content for the app');

const run = (s, ...a) => db.prepare(s).run(...a), refuse = (what, rule, f) => { try { f(); say(false, what + ' is refused'); } catch (e) { say(e.message.includes(rule), `${what} is refused: ${e.message}`); } };
let n = 1000; const version = (item, body, licence, author = 'w') => { run('INSERT INTO version VALUES (?, ?, ?, ?, ?, NULL)', ++n, item, JSON.stringify(body), author, new Date(Date.now() + n).toISOString()); if (licence) { run('INSERT OR IGNORE INTO source VALUES (?, ?, NULL)', 'https://example.org/' + licence, licence); run('INSERT INTO version_source VALUES (?, ?, 0)', n, 'https://example.org/' + licence); } return n; };
const review = (v, d, by = 'a', lang = null) => run('INSERT INTO review (version, decision, lang, reviewer, at) VALUES (?, ?, ?, ?, ?)', v, d, lang, by, new Date().toISOString());
const shown = item => (db.prepare('SELECT id FROM live WHERE item = ?').get(item) || {}).id, GOOD = 'Facts only, own words', it = { text: { it: 'Prova' } }, limit = { ...it, checked: '2026-12-01', review_by: '2027-05-01', park_url: 'https://example.org/park' };
run("INSERT INTO editor (id, email, role, active) VALUES ('w', NULL, 'editor', 1), ('a', NULL, 'approver', 1), ('x', NULL, 'approver', 0)"); const peak = backup.peak[0].id, own = 'text-' + peak; run("INSERT INTO item VALUES ('l', 'limit', NULL, 0), ('t', 'text', ?, 0)", peak);
const first = shown(own), v1 = version(own, it, GOOD); say(shown(own) === first, 'a new version does not change the app before approval');
refuse('approval by someone who only writes', 'Only an approver', () => review(v1, 'approved', 'w')); refuse('approval by a person switched off', 'Only an approver', () => review(v1, 'approved', 'x')); refuse('a second import', 'Only the first import', () => review(v1, 'carried over'));
refuse('writing by a person switched off', 'not active', () => version(own, it, GOOD, 'x'));
review(v1, 'approved'); say(shown(own) === v1, 'an approved version is shown');
const v2 = version(own, it, GOOD); review(v2, 'rejected'); say(shown(own) === v1, 'a rejected version is not shown, the earlier one stays');
refuse('approval of an older version', 'Only the newest', () => review(v1, 'approved')); review(v1, 'withdrawn'); say(shown(own) === undefined, 'a withdrawn item is not shown');
refuse('approval without a source', 'at least one source', () => review(version('t', it, null), 'approved')); refuse('approval without a licence', 'no licence', () => review(version('t', it, 'Not checked'), 'approved')); refuse('approval without Italian', 'Italian', () => review(version('t', { text: { en: 'Test' } }, GOOD), 'approved'));
for (const [k, x] of [['checked', '2026-02-31'], ['review_by', undefined], ['review_by', '2026-12-01'], ['park_url', 'park']]) refuse(`an access limit with ${k} = ${x}`, 'An access limit needs', () => review(version('l', { ...limit, [k]: x }, GOOD), 'approved'));
const v3 = version('l', limit, GOOD); review(v3, 'approved'); say(shown('l') === v3, 'a complete access limit is accepted');
refuse('changing a version', 'never changed', () => run("UPDATE version SET body = '{}' WHERE id = ?", v3)); refuse('deleting a version', 'never deleted', () => run('DELETE FROM version WHERE id = ?', v3)); refuse('changing a review', 'never changed', () => run("UPDATE review SET decision = 'approved'")); refuse('deleting a review', 'never deleted', () => run('DELETE FROM review'));
refuse('adding a source after review', 'keeps its sources', () => run('INSERT INTO version_source VALUES (?, ?, 1)', v3, 'https://example.org/Not checked')); refuse('removing a licence', 'not removed', () => run("UPDATE source SET licence = 'Not checked' WHERE url = ?", 'https://example.org/' + GOOD));
run("UPDATE editor SET email = 'someone', login = 'someone', github = 7 WHERE id = 'a'"); const [full, on] = back(db), other = fresh(); other.exec(D.restore(full)); say(JSON.stringify(back(other)) === JSON.stringify([full, on]), 'a restore also works after edits, reviews and changes of role'); say(!JSON.stringify(full).includes('someone'), 'the backup holds no email or GitHub name');
process.exit(bad ? 1 : 0);
