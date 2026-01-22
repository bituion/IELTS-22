import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const port = Number(process.env.PORT || 5173);

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

function safePath(urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0]);
  const p = path.normalize(decoded).replace(/^([/\\])+/, '');
  if (p.includes('..')) return null;
  return p;
}

const server = http.createServer(async (req, res) => {
  try {
    const urlPath = req.url || '/';
    const rel = safePath(urlPath);
    if (!rel) {
      res.writeHead(400);
      res.end('Bad path');
      return;
    }

    const fileRel = rel === '' ? 'index.html' : rel;
    const filePath = path.join(__dirname, fileRel);

    const stat = await fs.stat(filePath).catch(() => null);
    if (!stat || !stat.isFile()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': mime[ext] || 'application/octet-stream' });
    const buf = await fs.readFile(filePath);
    res.end(buf);
  } catch (e) {
    res.writeHead(500);
    res.end(String(e?.message || e));
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Server running: http://127.0.0.1:${port}/`);
  console.log('Open: http://127.0.0.1:' + port + '/index.html');
});
