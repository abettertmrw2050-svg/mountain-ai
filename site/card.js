// The pop-up for one peak, the same as in the panorama. Anything unknown is left out.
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
  if (a.source) { const s = make('small', L.source); a.source.split(' ; ').forEach((u, i) => { if (i) s.append(', '); let n = u; try { n = new URL(u).hostname.replace(/^www\./, ''); } catch (e) {} s.append(link(n, u)); }); box.append(s); }
  const group = (title, rows, row) => { if (!rows || !rows.length) return; const u = make('ul'); rows.forEach(r => u.append(row(r))); box.append(make('h3', title), u); };
  const item = (name, url, info, flag) => { const li = make('li'), d = make('div'), b = make('b'); b.append(link(name, url)); d.append(b); if (info) d.append(make('small', info)); if (flag) li.append(make('span', flag, 'flag')); li.append(d); return li; };
  const note = t => { const e = make('small', t); e.style.marginBottom = '4px'; return e; };
  // Closures come first. The page never says that a trail is open.
  const limit = x => { const e = make('p', '', 'limit'); if (!(x.review_by >= new Date().toISOString().slice(0, 10))) { e.append(L.recheck + ' ', link(L.park, x.park_url)); return e; } e.append(say(x.text.it), ' '); if (x.source) e.append(link(L.src, x.source)); return e; };
  if (t.access && t.access.length) box.append(make('h3', L.limits), ...t.access.map(limit));
  const trail = r => { const li = item(r.name || r.ref, r.url, [L.grade[r.difficulty] || r.difficulty, r.length_km && (+r.length_km.toFixed(1)).toLocaleString(code) + ' km', r.ascent_m && Math.round(r.ascent_m) + ' ' + L.up, r.time_forward && r.time_forward.replace(/^0/, '') + '\u00a0h'].filter(Boolean).join(', '), r.ref); (r.restrictions || []).forEach(x => li.lastChild.append(limit(x))); return li; };
  const all = t.trails || [];
  if (t.no_summit_trail) { const e = make('p'); e.append(say(t.no_summit_trail.it)); e.style.marginTop = '12px'; box.append(e); }
  group(L.summit, all.filter(r => r.reach === 'summit'), trail);
  const by = all.filter(r => r.reach !== 'summit'); group(L.close, by, trail); if (by.length) box.lastChild.before(note(L.closeNote));
  if (all.length) { const e = make('p', L.check + ' '); e.style.marginTop = '12px'; e.append(link(L.park, 'https://www.parcoabruzzo.it/rete-sentieristica.php')); box.append(e); }
  group(L.huts, t.huts, r => item(r.name, r.url, r.distance_km && r.distance_km.toLocaleString(code) + ' km')); if (t.huts && t.huts.length) box.lastChild.before(note(L.hutNote));
  const season = s => ({ 'all year, booking required': L.allyear + ', ' + L.booking, 'spring, autumn': L.spring, winter: L.winter })[s] || '';
  group(L.acts, t.activities, r => item(text[r.text.it] || r.text.it, r.url, season(r.season)));
};
