import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { publicFiles } from '../game-http.mjs';
import { isGameMasterPath } from '../gm-auth.mjs';
import { canEndScene, checkDraft, createDraft } from '../game/draft.mjs';
import { decodeSave, newGame } from '../game/engine.mjs';
import { storyResponse } from '../story-publishing.mjs';

test('Vercel routes the protected workshop to the function and leaves it out of the static build', async () => {
  const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
  for (const { source, destination } of config.rewrites) {
    assert.ok(isGameMasterPath(source) || source === '/story.json');
    assert.equal(publicFiles.has(source), false);
    const rewritten = new URL(destination, 'https://lantern.example');
    assert.equal(rewritten.pathname, '/api/game-master');
    assert.equal(rewritten.searchParams.get('_lantern_path'), source);
  }
  assert.ok(publicFiles.has('/index.html'));
});

test('The Vercel function handles login, editor assets, playtest and sign-out through Redis', async context => {
  context.mock.property(process, 'env', {
    ...process.env,
    HOLLOW_LANTERN_GM_PASSWORD: 'test-only-password',
    UPSTASH_REDIS_REST_URL: undefined,
    UPSTASH_REDIS_REST_TOKEN: undefined,
    KV_REST_API_URL: undefined,
    KV_REST_API_TOKEN: undefined,
    THE_HOLLOW_LANTERN_KV_REST_API_URL: 'https://redis.example',
    THE_HOLLOW_LANTERN_KV_REST_API_TOKEN: 'test-only-token',
  });
  const sessions = new Map();
  context.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, 'https://redis.example');
    assert.equal(init.headers.Authorization, 'Bearer test-only-token');
    const [operation, key, ...args] = JSON.parse(init.body);
    switch (operation) {
      case 'EVAL':
        if (args[1]?.endsWith(':published-story')) {
          const [, storyKey, expected, next] = args;
          const current = JSON.parse(sessions.get(storyKey) ?? 'null');
          if ((current?.revision ?? '') !== expected) return Response.json({ result: 0 });
          sessions.set(storyKey, next);
          return Response.json({ result: 1 });
        }
        assert.deepEqual(args.slice(-2), [5, 60]);
        return Response.json({ result: 0 });
      case 'GET':
        return Response.json({ result: sessions.get(key) ?? null });
      case 'SET':
        assert.deepEqual(args, ['1', 'EX', 28800]);
        sessions.set(key, args[0]);
        return Response.json({ result: 'OK' });
      case 'DEL':
        return Response.json({ result: Number(sessions.delete(key)) });
      default:
        throw new Error(`Unexpected Redis command ${operation}`);
    }
  });
  const { default: api } = await import('../api/game-master.mjs');
  const send = (path, options) => {
    const route = new URL('/api/game-master', 'https://lantern.example');
    route.searchParams.set('_lantern_path', path);
    return api.fetch(new Request(route, options));
  };
  const loginForm = await send('/gm.html');
  assert.match(await loginForm.text(), /Unlock Game Master/);
  assert.equal((await send('/game/gm.mjs')).status, 401);

  const login = await send('/gm.html', { method: 'POST', body: new URLSearchParams({ password: 'test-only-password' }) });
  assert.equal(login.status, 303);
  assert.equal(login.headers.get('location'), '/gm.html');
  assert.match(login.headers.get('set-cookie'), /; Secure$/);
  const headers = { Cookie: login.headers.get('set-cookie').split(';')[0] };
  assert.match(await (await send('/gm.html', { headers })).text(), /Story workshop/);
  assert.equal((await send('/game/gm.mjs', { headers })).status, 200);
  assert.equal((await send('/gm-playtest', { headers })).status, 200);
  assert.equal((await send('/gm-session', { headers })).headers.get('x-hollow-lantern-session'), 'active');

  const original = await (await send('/story.json')).json();
  assert.equal(original.revision, null);
  const draft = createDraft();
  draft.scenes.gate.title = 'A new lantern';
  draft.map.locations.gate.name = 'The Old Gate';
  const publish = (expectedRevision, authHeaders = headers, story = draft) => send('/gm-publish', {
    method: 'POST',
    headers: { ...authHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expectedRevision, draft: story }),
  });
  assert.equal((await publish(null, {})).status, 401);
  const invalid = structuredClone(draft);
  invalid.scenes.gate.choices[0].to = 'missing';
  assert.equal((await publish(null, headers, invalid)).status, 422);
  assert.deepEqual(await (await send('/story.json')).json(), original);
  const published = await (await publish(null)).json();
  assert.equal(published.draft.scenes.gate.title, 'A new lantern');
  assert.equal(published.draft.map.locations.gate.name, 'The Old Gate');
  const publicStory = await send('/story.json');
  assert.equal(publicStory.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await publicStory.json(), published);
  assert.equal((await publish(null)).status, 409);
  assert.notEqual((await (await publish(published.revision)).json()).revision, published.revision);

  const logout = await send('/gm-logout', { method: 'POST', headers: { ...headers, 'X-Hollow-Lantern-Request': 'sign-out' } });
  assert.equal(logout.status, 204);
  assert.equal((await send('/gm-session', { headers })).status, 401);
});

test('Saved progress can resume in an authored scene and keeps supplies if that scene is removed', () => {
  const saved = newGame('authored-inn');
  saved.coins = 19;
  const encoded = JSON.stringify(saved);
  const draft = createDraft();
  draft.scenes['authored-inn'] = { title: 'The inn' };
  assert.equal(decodeSave(encoded, draft.scenes).scene, 'authored-inn');
  delete draft.scenes['authored-inn'];
  assert.deepEqual(decodeSave(encoded, draft.scenes), { ...saved, scene: 'gate' });
});

test('An unavailable story store is distinguishable from an unpublished story', async () => {
  const request = new Request('https://lantern.example/story.json');
  assert.equal((await storyResponse(request, '/story.json', null)).status, 503);
  assert.equal((await (await storyResponse(request, '/story.json', { readStory: () => null })).json()).revision, null);
});

test('Text edits and undo keep the opening playable, and an accidental ending can be cleared', () => {
  const draft = createDraft();
  const opening = draft.scenes.gate;
  const original = opening.paragraphs[0];
  const choices = structuredClone(opening.choices);
  assert.equal(canEndScene(opening), false);
  opening.paragraphs[0] = 'A new sentence in the opening.';
  assert.deepEqual(checkDraft(draft), []);
  opening.paragraphs[0] = original;
  opening.end = true;
  assert.equal(checkDraft(draft).find(issue => issue.scene === 'gate')?.code, 'ending-conflict');
  opening.end = false;
  assert.deepEqual(checkDraft(draft), []);
  assert.deepEqual(opening.choices, choices);
  assert.equal(canEndScene(draft.scenes.living), true);
});
