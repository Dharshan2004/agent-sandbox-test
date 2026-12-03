const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { ElectionStore, ElectionError } = require('./election-store');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};
const MAX_BODY = 100 * 1024;

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new ElectionError('request body too large', 413));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new ElectionError('invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(res, urlPath) {
  const file = urlPath === '/' ? 'index.html' : urlPath.slice(1);
  const resolved = path.join(PUBLIC_DIR, path.normalize(file));
  if (!resolved.startsWith(PUBLIC_DIR) || !fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
    return false;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(resolved)] || 'application/octet-stream' });
  fs.createReadStream(resolved).pipe(res);
  return true;
}

/**
 * Builds the HTTP request handler.
 *
 * Routes:
 *   GET  /api/elections                 list elections
 *   POST /api/elections                 create { title, description, candidates: string[] }
 *   GET  /api/elections/:id             election details
 *   POST /api/elections/:id/votes       cast { voterId, candidateId }
 *   POST /api/elections/:id/close       close voting
 *   GET  /api/elections/:id/results     tallies and winners
 */
function createApp(store = new ElectionStore()) {
  return async function handler(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const parts = url.pathname.split('/').filter(Boolean);
    try {
      if (parts[0] === 'api' && parts[1] === 'elections') {
        const [, , id, action] = parts;
        if (parts.length === 2 && req.method === 'GET') return sendJson(res, 200, store.listElections());
        if (parts.length === 2 && req.method === 'POST') {
          return sendJson(res, 201, store.createElection(await readJson(req)));
        }
        if (parts.length === 3 && req.method === 'GET') return sendJson(res, 200, store.getElection(id));
        if (parts.length === 4 && action === 'votes' && req.method === 'POST') {
          return sendJson(res, 201, store.castVote(id, await readJson(req)));
        }
        if (parts.length === 4 && action === 'close' && req.method === 'POST') {
          return sendJson(res, 200, store.closeElection(id));
        }
        if (parts.length === 4 && action === 'results' && req.method === 'GET') {
          return sendJson(res, 200, store.getResults(id));
        }
        return sendJson(res, 404, { error: 'route not found' });
      }
      if (req.method === 'GET' && serveStatic(res, url.pathname)) return undefined;
      return sendJson(res, 404, { error: 'not found' });
    } catch (err) {
      if (err instanceof ElectionError) return sendJson(res, err.status, { error: err.message });
      console.error(err);
      return sendJson(res, 500, { error: 'internal server error' });
    }
  };
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  const store = new ElectionStore({ file: process.env.DATA_FILE });
  http.createServer(createApp(store)).listen(port, '0.0.0.0', () => {
    console.log(`Election app listening on http://localhost:${port}`);
  });
}

module.exports = { createApp };
