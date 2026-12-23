// Local preview: static files + the api/ functions, with the headers and redirects from vercel.json.
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

const require = createRequire(import.meta.url);
const root = resolve(import.meta.dirname, '..');
const config = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'));
const rules = (config.headers ?? []).map((r) => ({ re: new RegExp(`^${r.source}$`), headers: r.headers }));
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif',
  '.ico': 'image/x-icon', '.pdf': 'application/pdf', '.xml': 'application/xml', '.txt': 'text/plain',
};
const port = Number(process.env.PORT ?? 3000);

createServer(async (req, res) => {
  const { pathname: raw } = new URL(req.url, 'http://localhost');
  let pathname;
  try { pathname = decodeURIComponent(raw); } catch { res.writeHead(400).end(); return; }
  for (const { re, headers } of rules) if (re.test(raw)) for (const h of headers) res.setHeader(h.key, h.value);

  const redirect = (config.redirects ?? []).find((r) => decodeURIComponent(r.source) === pathname);
  if (redirect) { res.writeHead(308, { Location: redirect.destination }).end(); return; }

  const api = pathname.match(/^\/api\/([\w-]+)$/);
  if (api && existsSync(join(root, 'api', `${api[1]}.js`))) {
    // Same helpers Vercel's Node runtime adds.
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const text = Buffer.concat(chunks).toString();
    try { req.body = text && /json/.test(req.headers['content-type'] ?? '') ? JSON.parse(text) : text; } catch { req.body = undefined; }
    res.status = (code) => { res.statusCode = code; return res; };
    res.json = (data) => { res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(data)); return res; };
    return require(join(root, 'api', `${api[1]}.js`))(req, res);
  }

  let file = join(root, pathname === '/' ? 'index.html' : pathname);
  const servable = file.startsWith(root + sep) && existsSync(file) && statSync(file).isFile();
  if (!servable) { file = join(root, '404.html'); res.statusCode = 404; }
  res.setHeader('Content-Type', types[extname(file).toLowerCase()] ?? 'application/octet-stream');
  let body = existsSync(file) ? readFileSync(file) : Buffer.from('Not found');
  if (/\.(html|css|js|svg|xml|txt)$/.test(file) && /gzip/.test(req.headers['accept-encoding'] ?? '')) {
    res.setHeader('Content-Encoding', 'gzip');
    body = gzipSync(body);
  }
  res.end(body);
}).listen(port, () => console.log(`http://localhost:${port}`));
