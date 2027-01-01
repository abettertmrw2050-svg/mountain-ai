// The pop-up for one peak, the same as in the panorama. Anything unknown is left out.
// Where each peak in Italy is, and how it compares: a larger file, fetched once, when the first card opens.
let facts = null;
const known = () => facts = facts || fetch('facts.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(() => { facts = null; return null; });
window.Card = (box, p, { L, text, code, about, trails }) => {
  const make = (tag, t, cls) => { const e = document.createElement(tag); if (t) e.textContent = t; if (cls) e.className = cls; return e; };
  const link = (t, url) => { if (!/^https:\/\//.test(url || '')) return make('span', t); const a = make('a', t); a.href = url; a.target = '_blank'; a.rel = 'noopener'; return a; };
  const fill = (s, v) => s.replace(/\{(\w)\}/g, (m, k) => v[k]), height = q => (q.approx ? L.approx : '') + q.height + ' m';
  const a = about[p.id] || {}, t = trails[p.id] || {}; box.replaceChildren(); box.scrollTop = 0;
  // A sentence without a translation is shown in Italian, and says so.
  const say = x => { const e = make('span', text[x] || x); if (code !== 'it' && !text[x]) { e.lang = 'it'; e.append(make('small', L.only)); } return e; };
  if (p.behind) box.append(make('p', L.behind));
  if (p.main) box.append(make('p', fill(L.main, { h: height(p.main) })));
  if (p.place) box.append(make('p', L.place));
  if (a.it) { const e = make('p'); e.append(say(a.it)); box.append(e); }
  if (a.article) { const e = make('p'); e.append(link(L.article, a.article)); box.append(e); }
  const from = urls => { const s = make('small', L.source); urls.forEach((u, i) => { if (i) s.append(', '); let n = u; try { n = new URL(u).hostname.replace(/^www\./, ''); } catch (e) {} s.append(link(n, u)); }); return s; };
  if (a.source) box.append(from(a.source.split(' ; ')));
  const group = (title, rows, row) => { if (!rows || !rows.length) return; const u = make('ul'); rows.forEach(r => u.append(row(r))); box.append(make('h3', title), u); };
  const item = (name, url, info, flag) => { const li = make('li'), d = make('div'), b = make('b'); b.append(link(name, url)); d.append(b); if (info) d.append(make('small', info)); if (flag) li.append(make('span', flag, 'flag')); li.append(d); return li; };
  const note = t => { const e = make('small', t); e.style.marginBottom = '4px'; return e; };
  // Closures come first. The page never says that a trail is open.
  // Every notice and every activity names the site it comes from.
  const site = url => { try { return L.src + (code === 'fr' ? '\u00a0: ' : ': ') + new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
  const limit = x => { const e = make('p', '', 'limit'); if (!(x.review_by >= new Date().toISOString().slice(0, 10))) { e.append(L.recheck + ' ', link(L.park, x.park_url)); if (x.source) e.append('. ', link(site(x.source), x.source)); return e; } e.append(say(x.text.it), ' '); if (x.source) e.append(link(site(x.source), x.source)); return e; };
  if (t.access && t.access.length) box.append(make('h3', L.limits), ...t.access.map(limit));
  // Municipality, height among the Italian peaks, prominence, place. They arrive after the card is open.
  const data = make('div'); box.append(data);
  known().then(F => {
    const f = F && F.peaks[p.id]; if (!f || !data.isConnected) return;
    const dl = make('dl'), row = (name, value, why) => { const d = make('dd', value); if (why) d.append(make('small', why)); dl.append(make('dt', name), d); }, n = Math.max(1, F.scale.filter(h => h <= p.height).length);
    row(f[0].length > 1 ? L.municipalities : L.municipality, f[0].map(i => { const [town, province, region] = F.places[i]; return `${town} (${province}, ${region})`; }).join('; '));
    if (p.height < F.lowest) row(L.rank, fill(L.rankLow, { h: F.lowest })); else row(L.rank, n + '/100', fill(L.rankWhy, { n, h: F.lowest, t: F.tops.toLocaleString(code) }));
    // f[1] is 0 under 100 m, too little to give as a number, and missing where it could not be worked out. f[2] is the higher top close by.
    const over = F.higher[f[2]], drop = Math.round(f[1] / 10) * 10;
    row(L.prominence, f[1] ? L.approx + drop.toLocaleString(code) + ' m' : f[1] === 0 ? L.prominenceLow : L.prominenceNone, L.prominenceWhy + (over ? ' ' + fill(L.prominenceTop, { t: over[0], h: over[1] }) : ''));
    row(L.position, p.lat.toFixed(4) + ', ' + p.lon.toFixed(4)); data.append(make('h3', L.facts2), dl);
  });
  // Without a source there is no text, and the card says so.
  const told = (title, t) => { const e = make('p'); e.append(t ? say(t) : L.noSource); box.append(make('h3', title), e); };
  // A minor top with the same name shows the texts of the one that has them, and says which.
  told(L.origin, a.origin); told(L.history, a.history); if (a.toldOf) box.append(make('small', fill(L.toldOf, { t: a.toldOf[0], h: a.toldOf[1] }))); if (a.told) box.append(from(a.told));
  const trail = r => { const li = item(r.name || r.ref, r.url, [L.grade[r.difficulty] || r.difficulty, r.length_km && (+r.length_km.toFixed(1)).toLocaleString(code) + ' km', r.ascent_m && Math.round(r.ascent_m) + ' ' + L.up, r.time_forward && r.time_forward.replace(/^0/, '') + '\u00a0h'].filter(Boolean).join(', '), r.ref); (r.restrictions || []).forEach(x => li.lastChild.append(limit(x))); return li; };
  const all = t.trails || [];
  if (t.no_summit_trail) { const e = make('p'); e.append(say(t.no_summit_trail.it)); e.style.marginTop = '12px'; box.append(e); }
  group(L.summit, all.filter(r => r.reach === 'summit'), trail);
  const by = all.filter(r => r.reach !== 'summit'); group(L.close, by, trail); if (by.length) box.lastChild.before(note(L.closeNote));
  if (all.length) { const e = make('p', L.check + ' '); e.style.marginTop = '12px'; e.append(link(L.park, 'https://www.parcoabruzzo.it/rete-sentieristica.php')); box.append(e); }
  group(L.huts, t.huts, r => item(r.name, r.url, r.distance_km && r.distance_km.toLocaleString(code) + ' km')); if (t.huts && t.huts.length) box.lastChild.before(note(L.hutNote));
  const season = s => ({ 'all year, booking required': L.allyear + ', ' + L.booking, 'spring, autumn': L.spring, winter: L.winter })[s] || '';
  group(L.acts, t.activities, r => item(text[r.text.it] || r.text.it, r.url, [season(r.season), site(r.url)].filter(Boolean).join('. ')));
};
