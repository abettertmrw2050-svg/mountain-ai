// Rules for the content and the files. Any line starting with FAIL stops a release.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process'), R = path.join(__dirname, '..'), S = path.join(R, 'site');
const json = f => JSON.parse(fs.readFileSync(path.join(R, f), 'utf8')); let bad = 0;
const rule = (name, wrong) => { if (wrong.length) { bad++; console.log('FAIL', name, '\n    ' + wrong.slice(0, 10).join('\n    ')); } else console.log('ok  ', name); };
const LANGS = ['it', 'en', 'fr', 'es', 'de', 'sv'], https = u => /^https:\/\/[^ ]+$/.test(u || '');
const about = json('data/descriptions.json'), trails = json('data/trails.json'), langs = Object.fromEntries(LANGS.map(l => [l, json(`site/lang/${l}.json`)])), ids = new Set(json('site/peaks.json').map(p => p[8]));

rule('every description has a text and a linked source', Object.entries(about).filter(([, d]) => !d.it || !d.source || !d.source.split(' ; ').every(u => /^https?:\/\/[^ ]+$/.test(u))).map(x => x[0]));
rule('descriptions and trails belong to a known peak', [...Object.keys(about), ...Object.keys(trails)].filter(k => !ids.has(k)));
const limits = Object.entries(trails).flatMap(([k, t]) => [...(t.access || []), ...t.trails.flatMap(r => r.restrictions || [])].map(x => [k, x]));
rule('every access limit has a source, a park link and the date it was checked', limits.filter(([, x]) => !x.text.it || !https(x.source) || !https(x.park_url) || !/^\d{4}-\d\d-\d\d$/.test(x.checked || '')).map(([k, x]) => k + ' ' + JSON.stringify(x).slice(0, 160)));
rule('no text says that a trail is open', limits.filter(([, x]) => /è apert|is open\b/i.test(x.text.it + ' ' + x.text.en)).map(([k, x]) => k + ' ' + x.text.it));

const said = new Set(Object.values(about).map(d => d.it)); (function walk(x) { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') { if (x.it && x.en) said.add(x.it); Object.values(x).forEach(walk); } })(trails);
rule('every sentence is translated into every language', LANGS.slice(1).flatMap(l => [...said].filter(t => !langs[l].text[t]).map(t => l + ': ' + t)));
rule('every language has the same page wording', LANGS.flatMap(l => Object.keys(langs.it.ui).filter(k => langs.it.ui[k] !== '' && !langs[l].ui[k]).map(k => l + ': ' + k)));
const before = ['trails.json', 'descriptions.json', ...LANGS.map(l => `lang/${l}.json`)].map(f => [f, fs.readFileSync(path.join(S, f), 'utf8')]);
execFileSync('python3', [path.join(R, 'tools/content.py')]); execFileSync('python3', [path.join(R, 'tools/lang.py')]);
rule('the app files match the master copies in data/ (run: npm run build)', before.filter(([f, t]) => fs.readFileSync(path.join(S, f), 'utf8') !== t).map(x => x[0]));

const NOTICE = ['openstreetmap.org/copyright', 'produced using Copernicus WorldDEM-30', 'DLR e.V. 2010–2014', 'Airbus Defence and Space GmbH 2014–2018', 'do not incur any liability for any use of the Copernicus WorldDEM-30'];
const text = f => fs.readFileSync(path.join(S, f), 'utf8');
rule('pages that show map data carry the licence notices', [['index.html'], ['panorama.html'], ['photo.html', 'photo.js']].flatMap(p => { const t = p.map(text).join('\n'); return NOTICE.filter(n => !t.includes(n)).map(n => p[0] + ': ' + n); }));
rule('sample photos name their author and licence', json('site/samples.json').filter(s => !s.by || !s.licence || !s.licenceName || !s.page).map(s => s.file));
rule('no page has code inside the HTML, which the security policy would block', fs.readdirSync(S).filter(f => f.endsWith('.html')).filter(f => /<script>|\son[a-z]+=/.test(text(f))));

const files = fs.readdirSync(S, { recursive: true }).map(f => path.join(S, f)).filter(f => fs.statSync(f).isFile());
rule('files stay within the free limits (20,000 files, 25 MiB each)', files.length > 20000 ? [files.length + ' files'] : files.filter(f => fs.statSync(f).size > 25 * 1024 * 1024));
const index = json('site/index.json'); rule('every terrain tile in the index exists', [...index.near.map(k => 'n' + k), ...index.mid.map(k => 'm' + k), 'far'].filter(k => !fs.existsSync(path.join(S, 't', k + '.png'))));
// The font licence must keep its copyright line, which has the author's public address.
rule('no email address or key in the repository', execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: R, encoding: 'utf8' }).trim().split('\n').filter(f => /\.(js|py|json|jsonc|md|html|txt|csv|yml)$/.test(f) && f !== 'package-lock.json' && f !== 'site/f/OFL.txt' && fs.existsSync(path.join(R, f))).filter(f => /[\w.+-]+@(?!users\.noreply|\d)[\w-]+\.(com|it|org|net)\b|-{5}BEGIN|gh[pousr]_\w{20}/.test(fs.readFileSync(path.join(R, f), 'utf8'))));
const single = Object.values(about).filter(d => !d.source.includes(' ; ')).length; console.log(`note  ${single} of ${Object.keys(about).length} descriptions rest on one source; ${limits.length} access limits, none confirmed by the park`);
process.exit(bad ? 1 : 0);
