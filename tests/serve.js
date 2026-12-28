// Serves site/ with the headers of site/_headers, as the live host does. Alone: node tests/serve.js, then http://localhost:8080
const http = require('http'), fs = require('fs'), path = require('path'), S = path.join(__dirname, '..', 'site');
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.json': 'application/json' };
const rules = []; for (const l of fs.readFileSync(path.join(S, '_headers'), 'utf8').split('\n')) if (/^\//.test(l)) rules.push([l.trim(), []]); else if (l.trim()) rules[rules.length - 1][1].push(l.trim());
module.exports = (port, extra = {}) => new Promise(done => {
  const s = http.createServer((q, r) => {
    const u = decodeURIComponent(q.url.split('?')[0]), pre = Object.keys(extra).find(k => u.startsWith(k)), root = pre ? extra[pre] : S, f = path.join(root, pre ? u.slice(pre.length) : u === '/' ? 'index.html' : u);
    if (!f.startsWith(root) || u === '/_headers') { r.writeHead(404); return r.end(); }
    fs.readFile(f, (e, b) => {
      if (e) { r.writeHead(404); return r.end(); }
      r.setHeader('content-type', TYPE[path.extname(f)] || 'application/octet-stream');
      for (const [p, h] of rules) if (p.endsWith('*') ? u.startsWith(p.slice(0, -1)) : u === p) for (const x of h) { if (x.startsWith('! ')) r.removeHeader(x.slice(2)); else { const i = x.indexOf(':'); r.setHeader(x.slice(0, i), x.slice(i + 1).trim()); } }
      r.end(b);
    });
  }).listen(port, () => done(s));
});
if (require.main === module) module.exports(+process.env.PORT || 8080).then(() => console.log('http://localhost:' + (process.env.PORT || 8080)));
