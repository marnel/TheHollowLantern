import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGameMasterAuth } from '../gm-auth.mjs';

async function send(auth, path, { cookie, password, headers = {}, method = password === undefined ? 'GET' : 'POST' } = {}) {
  const url = new URL(path, 'http://localhost');
  const request = new Request(url, {
    method,
    headers: cookie ? { cookie, ...headers } : headers,
    body: password === undefined ? undefined : new URLSearchParams({ password }),
  });
  const response = await auth.handle(request, url, '127.0.0.1');
  if (!response) return { handled: false };
  return { handled: true, status: response.status, headers: Object.fromEntries(response.headers), body: await response.text() };
}

test('Game Master requires a valid session, even when the editor and entry script are requested directly', async () => {
  const auth = createGameMasterAuth({ password: 'test-only-password' });

  assert.match((await send(auth, '/gm.html')).body, /Unlock Game Master/);
  assert.equal((await send(auth, '/game/gm-entry.mjs')).status, 401);
  assert.equal((await send(auth, '/gm-session')).status, 401);
  assert.equal((await send(auth, '/gm.html', { password: 'incorrect' })).status, 401);

  const login = await send(auth, '/gm.html?unlock=1', { password: 'test-only-password' });
  assert.equal(login.status, 303);
  assert.equal(login.headers.location, '/gm.html');
  const cookie = login.headers['set-cookie'].split(';')[0];
  const proof = await send(auth, '/gm-session', { cookie });
  assert.equal(proof.status, 204);
  assert.equal(proof.headers['x-hollow-lantern-session'], 'active');
  assert.equal((await send(auth, '/gm.html?scene=river', { cookie })).handled, false);
  assert.match((await send(auth, '/gm.html?unlock=1', { cookie })).body, /Unlock Game Master/);

  assert.equal((await send(auth, '/gm-logout', { cookie, method: 'POST' })).status, 303);
  assert.equal((await send(auth, '/gm-session', { cookie })).status, 401);
});

test('The sign-out button expires the cookie, revokes the session and can retry safely', async () => {
  const auth = createGameMasterAuth({ password: 'test-only-password' });
  const login = await send(auth, '/gm.html', { password: 'test-only-password' });
  const cookie = login.headers['set-cookie'].split(';')[0];
  const request = { cookie, method: 'POST', headers: { 'x-hollow-lantern-request': 'sign-out' } };

  assert.equal((await send(auth, '/gm-session', { cookie })).status, 204);
  const logout = await send(auth, '/gm-logout', request);
  assert.equal(logout.status, 204);
  assert.equal(logout.headers['x-hollow-lantern-signed-out'], 'yes');
  assert.match(logout.headers['set-cookie'], /Max-Age=0/);
  assert.equal((await send(auth, '/gm-session', { cookie })).status, 401);
  assert.equal((await send(auth, '/index.html?playtest', { cookie })).headers.location, '/gm.html');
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

test('Separate game instances share sessions, sign-out and attempt limits', async () => {
  const { createMemoryStore } = await import('../gm-store.mjs');
  const store = createMemoryStore();
  const first = createGameMasterAuth({ password: 'test-only-password', store, secureCookie: true });
  const second = createGameMasterAuth({ password: 'test-only-password', store, secureCookie: true });
  const login = await send(first, '/gm.html', { password: 'test-only-password' });
  assert.match(login.headers['set-cookie'], /; Secure$/);
  const cookie = login.headers['set-cookie'].split(';')[0];
  assert.equal((await send(second, '/gm-session', { cookie })).status, 204);
  assert.equal((await send(second, '/gm-playtest', { cookie })).handled, false);
  await send(second, '/gm-logout', { cookie, method: 'POST' });
  assert.equal((await send(first, '/gm-session', { cookie })).status, 401);
  for (let i = 0; i < 5; i++) {
    assert.equal((await send(i % 2 ? first : second, '/gm.html', { password: 'wrong' })).status, 401);
  }
  assert.equal((await send(first, '/gm.html', { password: 'test-only-password' })).status, 429);
});
