import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { createGameMasterAuth } from '../gm-auth.mjs';

async function send(auth, path, { cookie, password, headers = {}, method = password === undefined ? 'GET' : 'POST' } = {}) {
  const form = password === undefined ? [] : [Buffer.from(new URLSearchParams({ password }).toString())];
  const request = Object.assign(Readable.from(form), {
    method, headers: { cookie, ...headers }, socket: { remoteAddress: '127.0.0.1' },
  });
  const result = { headers: {} };
  const response = {
    writeHead(status, headers) {
      Object.assign(result.headers, headers);
      result.status = status;
    },
    setHeader(name, value) {
      result.headers[name] = value;
    },
    end(body) {
      result.body = body;
    },
  };
  result.handled = await auth.handle(request, response, new URL(path, 'http://localhost'));
  return result;
}

test('Game Master requires a valid session, even when the editor and entry script are requested directly', async () => {
  const auth = createGameMasterAuth({ password: 'test-only-password' });

  assert.match((await send(auth, '/gm.html')).body, /Unlock Game Master/);
  assert.equal((await send(auth, '/game/gm-entry.mjs')).status, 401);
  assert.equal((await send(auth, '/gm-session')).status, 401);
  assert.equal((await send(auth, '/gm.html', { password: 'incorrect' })).status, 401);

  const login = await send(auth, '/gm.html?unlock=1', { password: 'test-only-password' });
  assert.equal(login.status, 303);
  assert.equal(login.headers.Location, '/gm.html');
  const cookie = login.headers['Set-Cookie'].split(';')[0];
  const proof = await send(auth, '/gm-session', { cookie });
  assert.equal(proof.status, 204);
  assert.equal(proof.headers['X-Hollow-Lantern-Session'], 'active');
  assert.equal((await send(auth, '/gm.html?scene=river', { cookie })).handled, false);
  assert.match((await send(auth, '/gm.html?unlock=1', { cookie })).body, /Unlock Game Master/);

  assert.equal((await send(auth, '/gm-logout', { cookie, method: 'POST' })).status, 303);
  assert.equal((await send(auth, '/gm-session', { cookie })).status, 401);
});

test('The sign-out button expires the cookie, revokes the session and can retry safely', async () => {
  const auth = createGameMasterAuth({ password: 'test-only-password' });
  const login = await send(auth, '/gm.html', { password: 'test-only-password' });
  const cookie = login.headers['Set-Cookie'].split(';')[0];
  const request = { cookie, method: 'POST', headers: { 'x-hollow-lantern-request': 'sign-out' } };

  assert.equal((await send(auth, '/gm-session', { cookie })).status, 204);
  const logout = await send(auth, '/gm-logout', request);
  assert.equal(logout.status, 204);
  assert.equal(logout.headers['X-Hollow-Lantern-Signed-Out'], 'yes');
  assert.match(logout.headers['Set-Cookie'], /Max-Age=0/);
  assert.equal((await send(auth, '/gm-session', { cookie })).status, 401);
  assert.equal((await send(auth, '/index.html?playtest', { cookie })).headers.Location, '/gm.html');
  assert.equal((await send(auth, '/gm-logout', request)).status, 204);
});

test('A missing password locks the editor while leaving the game available', async () => {
  const auth = createGameMasterAuth({});
  assert.equal((await send(auth, '/')).handled, false);
  const editor = await send(auth, '/gm.html?unlock=1');
  assert.equal(editor.status, 503);
  assert.match(editor.body, /locked until the server password is configured/);
  assert.equal((await send(auth, '/gm-session')).status, 401);
});
