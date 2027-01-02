// Rules for the content and the files. Any line starting with FAIL stops a release.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process'), R = path.join(__dirname, '..'), S = path.join(R, 'site');
const json = f => JSON.parse(fs.readFileSync(path.join(R, f), 'utf8')); let bad = 0;
const rule = (name, wrong) => { if (wrong.length) { bad++; console.log('FAIL', name, '\n    ' + wrong.slice(0, 10).join('\n    ')); } else console.log('ok  ', name); };
const LANGS = ['it', 'en', 'fr', 'es', 'de', 'sv'], https = u => /^https:\/\/[^ ]+$/.test(u || '');
const items = json('data/content.json').items, langs = Object.fromEntries(LANGS.map(l => [l, json(`site/lang/${l}.json`)])), ids = new Set(json('site/peaks.json').map(p => p[8]));
const of = kind => items.filter(i => i.kind === kind), day = d => /^\d{4}-\d\d-\d\d$/.test(d || ''), name = i => i.id;

rule('every published item has a source with a recorded licence', items.filter(i => !i.sources.length || !i.sources.every(s => /^https?:\/\/[^ ]+$/.test(s.url) && s.licence && s.licence !== 'Not checked')).map(name));
rule('every item belongs to a known peak', items.filter(i => i.kind === 'limit' ? !i.body.applies.length || !i.body.applies.every(a => ids.has(a.peak)) : !ids.has(i.peak)).map(name));
const limits = of('limit');
rule('every access limit has a linked source, a park link, the date it was checked and a later date to check it again', limits.filter(({ body: x, sources }) => !x.text.it || !https(sources[0].url) || !https(x.park_url) || !day(x.checked) || !day(x.review_by) || x.review_by <= x.checked).map(name));
const saysOpen = require('../tools/open.js');
rule('the open-trail rule catches it in six languages', ['Il sentiero è aperto.', 'I rifugi sono sempre aperti', 'The trail is open', 'Le sentier est ouvert', 'El sendero está abierto', 'Der Weg ist geöffnet', 'Leden är öppen'].filter(t => !saysOpen(t)).concat(['The valley opens into a bowl', 'È vietato lasciare aperti i cancelli'].filter(saysOpen)));
rule('no text says that a trail is open', items.filter(i => i.body.text && Object.values(i.body.text).some(saysOpen)).map(name));
rule('every text exists in Italian', items.filter(i => i.body.text && !i.body.text.it).map(name));
// Name and history are approved with the pull request, so their rules are here and not in the database.
const origins = Object.entries(json('data/origins.json')), told = origins.flatMap(([p, o]) => ['origin', 'history'].filter(k => o[k]).map(k => [`${o.name}: ${k}`, o[k]]));
rule('every name and history belongs to a known peak and has https sources with a recorded licence', origins.filter(([p, o]) => !ids.has(p) || !(o.origin || o.history) || !o.sources.length || !o.sources.every(s => https(s.url) && s.licence && s.licence !== 'Not checked')).map(([p, o]) => o.name));
rule('every name and history is written in six languages', told.filter(([n, t]) => !LANGS.every(l => (t[l] || '').trim())).map(x => x[0]));
rule('no name or history says that a trail is open', told.filter(([n, t]) => Object.values(t).some(saysOpen)).map(x => x[0]));
const wiki = Object.entries(json('data/wikipedia.json'));
rule('every Wikipedia link belongs to a known peak, and none to two', wiki.filter(([p, u], i) => !ids.has(p) || !/^https:\/\/it\.wikipedia\.org\/wiki\/[^\s"<>]+$/.test(u) || wiki.findIndex(x => x[1] === u) !== i).map(x => x[1]));
const shared = Object.entries(json('site/descriptions.json')).filter(([p, d]) => d.toldOf).map(([p, d]) => [p, d.toldOf[0]]);
rule('only tops with the same name share the name and history of the main one', [['n9813215206', 'Monte Cairo'], ['n2942145669', 'Monte Marsicano']].filter(([p, t]) => !shared.some(x => x[0] === p && x[1] === t)).map(x => x[1]).concat(['n2285409844', 'n2925606138', 'n11251315510'].filter(p => shared.some(x => x[0] === p))));
const routes = Object.entries(json('data/activities.json')), shown = Object.entries(json('site/trails.json')), PARKS = ['parcoabruzzo.it', 'parcomajella.it', 'gransassolagapark.it', 'sibillini.net', 'parcosirentevelino.it', 'parcomontisimbruini.it', 'parcoaurunci.it'];
rule('every route from a park belongs to a known peak, is written in six languages and never says a trail is open', routes.filter(([p, o]) => !ids.has(p) || !o.activities.every(a => LANGS.every(l => (a.text[l] || '').trim()) && !Object.values(a.text).some(saysOpen) && day(a.checked) && a.source.licence)).map(([p, o]) => o.name));
rule('things to do come only from official park sites', shown.flatMap(([p, t]) => (t.activities || []).filter(a => !https(a.url) || !PARKS.includes(new URL(a.url).hostname.replace(/^www\./, ''))).map(a => p + ': ' + a.url)));
rule('every notice on a card has a source', shown.flatMap(([p, t]) => [...(t.access || []), ...(t.trails || []).flatMap(r => r.restrictions || [])].filter(x => !https(x.source)).map(() => p)));
const facts = json('site/facts.json'), drop = p => facts.peaks[p][1], over = p => (facts.higher[facts.peaks[p][2]] || [])[0];
rule('prominence: a main top and an island top have a number, a minor top names the higher one', [['Monte Cairo', drop('n2285409838') > 1000], ['Monte Marsicano EST', drop('n2942145669') > 600], ['Monte Marsicano', drop('n26863897') === 0 && over('n26863897') === 'Monte Marsicano EST'], ['Monte Capanne', drop('n5669364389') > 900]].filter(x => !x[1]).map(x => x[0]));
rule('the facts file fits the peaks: known ids, existing places, a rising scale of 99 heights', [...Object.entries(facts.peaks).filter(([p, [towns, drop]]) => !ids.has(p) || !towns.length || !towns.every(i => facts.places[i] && facts.places[i].every(Boolean)) || drop !== undefined && drop !== 0 && !(drop >= 100)).map(x => x[0]), ...(facts.lowest === 500 && facts.scale[0] >= facts.lowest && facts.scale.length === 99 && facts.scale.every((h, i) => !i || h >= facts.scale[i - 1]) ? [] : ['scale'])]);
rule('known summits lie in the right municipality', [['n26863897', 'Opi'], ['n2285409838', 'Terelle'], ['n9922548051', 'Pietracamela'], ['n6135166710', 'Abbadia San Salvatore']].filter(([p, t]) => !facts.peaks[p] || !facts.peaks[p][0].some(i => facts.places[i][0] === t)).map(x => x.join(': ')));
rule('every language has the same page wording', LANGS.flatMap(l => Object.keys(langs.it.ui).filter(k => langs.it.ui[k] !== '' && !langs[l].ui[k]).map(k => l + ': ' + k)));
const before = ['trails.json', 'descriptions.json', ...LANGS.map(l => `lang/${l}.json`)].map(f => [f, fs.readFileSync(path.join(S, f), 'utf8')]);
execFileSync('python3', [path.join(R, 'tools/content.py')]); execFileSync('python3', [path.join(R, 'tools/lang.py')]);
rule('the app files match the master copies in data/ (run: npm run build)', before.filter(([f, t]) => fs.readFileSync(path.join(S, f), 'utf8') !== t).map(x => x[0]));

const NOTICE = ['openstreetmap.org/copyright', 'produced using Copernicus WorldDEM-30', 'DLR e.V. 2010–2014', 'Airbus Defence and Space GmbH 2014–2018', 'do not incur any liability for any use of the Copernicus WorldDEM-30'];
const text = f => fs.readFileSync(path.join(S, f), 'utf8');
rule('pages that show map data carry the licence notices', [['index.html'], ['panorama.html'], ['photo.html', 'photo.js'], ['foto.html']].flatMap(p => { const t = p.map(text).join('\n'); return NOTICE.filter(n => !t.includes(n)).map(n => p[0] + ': ' + n); }));
rule('sample photos name their author and licence', json('site/samples.json').filter(s => !s.by || !s.licence || !s.licenceName || !s.page).map(s => s.file));
rule('no page has code inside the HTML, which the security policy would block', fs.readdirSync(S).filter(f => f.endsWith('.html')).filter(f => /<script>|\son[a-z]+=/.test(text(f))));

const files = fs.readdirSync(S, { recursive: true }).map(f => path.join(S, f)).filter(f => fs.statSync(f).isFile());
rule('files stay within the free limits (20,000 files, 25 MiB each)', files.length > 20000 ? [files.length + ' files'] : files.filter(f => fs.statSync(f).size > 25 * 1024 * 1024));
const index = json('site/index.json'); rule('every terrain tile in the index exists', [...index.near.map(k => 'n' + k), ...index.mid.map(k => 'm' + k), 'far'].filter(k => !fs.existsSync(path.join(S, 't', k + '.png'))));
rule('every map tile in the index exists', index.ways.length ? index.ways.filter(k => !fs.existsSync(path.join(S, 'w', k + '.bin'))) : ['none']);
// The font licence must keep its copyright line, which has the author's public address.
rule('no email address or key in the repository', execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: R, encoding: 'utf8' }).trim().split('\n').filter(f => /\.(js|py|json|jsonc|md|html|txt|csv|yml)$/.test(f) && f !== 'package-lock.json' && f !== 'site/f/OFL.txt' && fs.existsSync(path.join(R, f))).filter(f => /[\w.+-]+@(?!users\.noreply|example\.org|\d)[\w-]+\.(com|it|org|net)\b|-{5}BEGIN|gh[pousr]_\w{20}/.test(fs.readFileSync(path.join(R, f), 'utf8'))));
const today = new Date().toISOString().slice(0, 10), texts = items.filter(i => i.body.text), single = of('text').filter(i => i.sources.length < 2).length;
console.log(`note  ${single} of ${of('text').length} descriptions rest on one source`);
console.log(`note  ${items.filter(i => !i.reviewed).length} of ${items.length} published items were carried over and never reviewed`);
console.log(`note  ${limits.filter(i => i.body.review_by < today).length} of ${limits.length} access limits are past their date and hidden in the app`);
for (const l of LANGS.slice(1)) console.log(`note  ${l}: ${texts.filter(i => !i.body.text[l]).length} texts missing, ${texts.filter(i => i.languages_checked.includes(l)).length} of ${texts.length} checked by a speaker`);
process.exit(bad ? 1 : 0);
