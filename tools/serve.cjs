// Jednoduchý lokální server pro vývoj: posílá Cache-Control: no-store, takže se po úpravách vždy načte aktuální verze.
// Spuštění: node tools/serve.cjs [port]   (výchozí port 8080)
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), port = Number(process.argv[2]) || 8080;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };
http.createServer((q, r) => {
  const rel = decodeURIComponent(q.url.split('?')[0]), f = path.join(root, rel === '/' ? 'index.html' : rel);
  if (!f.startsWith(root)) { r.writeHead(403); return r.end(); }
  fs.readFile(f, (e, d) => {
    if (e) { r.writeHead(404); return r.end('Nenalezeno'); }
    r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); r.end(d);
  });
}).listen(port, () => console.log(`Hra běží na http://localhost:${port}`));
