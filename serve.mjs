import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { createGameMasterAuth } from './gm-auth.mjs';

const { values } = parseArgs({
  options: { host: { type: 'string', default: '127.0.0.1' }, port: { type: 'string', default: '4173' } },
});
const port = Number(values.port);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Choose a port between 1 and 65535.');
const gmAuth = createGameMasterAuth({
  password: process.env.HOLLOW_LANTERN_GM_PASSWORD,
  secureCookie: process.env.HOLLOW_LANTERN_GM_SECURE_COOKIE === '1',
});

const files = new Map([
  ['/index.html', 'text/html; charset=utf-8'],
  ['/styles.css', 'text/css; charset=utf-8'],
  ['/gm.html', 'text/html; charset=utf-8'],
  ['/gm.css', 'text/css; charset=utf-8'],
  ['/assets/vesper-hollow.jpg', 'image/jpeg'],
  ['/game/app.mjs', 'text/javascript; charset=utf-8'],
  ['/game/draft.mjs', 'text/javascript; charset=utf-8'],
  ['/game/gm-entry.mjs', 'text/javascript; charset=utf-8'],
  ['/game/gm.mjs', 'text/javascript; charset=utf-8'],
  ['/game/engine.mjs', 'text/javascript; charset=utf-8'],
  ['/game/story.mjs', 'text/javascript; charset=utf-8'],
]);

createServer(async (request, response) => {
  try {
    if (!request.url.startsWith('/')) {
      response.writeHead(400).end('Invalid request path');
      return;
    }
    const url = new URL(request.url, 'http://localhost');
    if (await gmAuth.handle(request, response, url)) return;
    if (!['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    const file = url.pathname === '/' ? '/index.html' : url.pathname;
    const contentType = files.get(file);
    if (!contentType) {
      response.writeHead(404).end('Not found');
      return;
    }
    const data = await readFile(new URL(`.${file}`, import.meta.url));
    response.writeHead(200, { 'Content-Type': contentType, 'Content-Length': data.length });
    response.end(request.method === 'HEAD' ? undefined : data);
  } catch {
    if (!response.headersSent) response.writeHead(500).end('Unable to complete the request');
    else response.destroy();
  }
}).listen(port, values.host, () => {
  console.log(`The Hollow Lantern is running at http://${values.host}:${port}`);
  if (!gmAuth.configured) console.log('Game Master is locked. Set HOLLOW_LANTERN_GM_PASSWORD before starting the server to enable sign-in.');
});
