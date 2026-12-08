import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { parseArgs } from 'node:util';
import { createGameMasterAuth } from './gm-auth.mjs';
import { gameResponse } from './game-http.mjs';
import { createMemoryStore } from './gm-store.mjs';

const { values } = parseArgs({
  options: { host: { type: 'string', default: '127.0.0.1' }, port: { type: 'string', default: '4173' } },
});
const port = Number(values.port);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Choose a port between 1 and 65535.');
const store = createMemoryStore();
const auth = createGameMasterAuth({
  password: process.env.HOLLOW_LANTERN_GM_PASSWORD,
  secureCookie: process.env.HOLLOW_LANTERN_GM_SECURE_COOKIE === '1',
  store,
});

createServer(async (incoming, outgoing) => {
  try {
    if (!incoming.url.startsWith('/')) {
      outgoing.writeHead(400).end('Invalid request path');
      return;
    }
    const url = new URL(incoming.url, 'http://localhost');
    const options = { method: incoming.method, headers: incoming.headers };
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(incoming.method)) {
      options.body = Readable.toWeb(incoming);
      options.duplex = 'half';
    }
    const response = await gameResponse(new Request(url, options), auth, url, incoming.socket.remoteAddress, store);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body).pipe(outgoing);
    else outgoing.end();
  } catch {
    if (!outgoing.headersSent) outgoing.writeHead(500).end('Unable to complete the request');
    else outgoing.destroy();
  }
}).listen(port, values.host, () => {
  console.log(`The Hollow Lantern is running at http://${values.host}:${port}`);
  if (!auth.configured) console.log('Game Master is locked. Set HOLLOW_LANTERN_GM_PASSWORD before starting the server to enable sign-in.');
});
