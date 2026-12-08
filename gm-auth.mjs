import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createMemoryStore } from './gm-store.mjs';

const sessionCookie = 'hollow_lantern_gm';
const sessionSeconds = 8 * 60 * 60;
const maxFormBytes = 8192;
const pageHeaders = {
  'Content-Type': 'text/html; charset=utf-8',
  'Content-Security-Policy': "default-src 'none'; style-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
};

function digest(value) {
  return createHash('sha256').update(value).digest();
}

function reply(request, status, headers, body) {
  return new Response(request.method === 'HEAD' ? undefined : body, {
    status, headers: { 'Cache-Control': 'no-store', ...headers },
  });
}

function passwordPage(request, status, message, configured, headers) {
  return reply(request, status, { ...pageHeaders, ...headers }, `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Game Master sign-in · The Hollow Lantern</title>
  <link rel="stylesheet" href="/styles.css">
</head>
<body>
  <main class="panel gm-login">
    <p class="eyebrow">THE HOLLOW LANTERN</p>
    <h1>Game Master</h1>
    <p${status >= 400 && message ? ' role="alert"' : ''}>${message || 'Enter the Game Master password to open the story workshop.'}</p>
    ${configured ? `<form method="post">
      <label for="gm-password">Password</label>
      <input id="gm-password" type="password" name="password" autocomplete="current-password" required autofocus>
      <button class="primary" type="submit">Unlock Game Master</button>
    </form>` : ''}
    <a class="gm-link" href="/">Back to game</a>
  </main>
</body>
</html>`);
}

async function readPassword(request) {
  if (!request.body || Number(request.headers.get('content-length')) > maxFormBytes) return null;
  let bytes = 0;
  const chunks = [];
  for await (const chunk of request.body.values({ preventCancel: true })) {
    bytes += chunk.length;
    if (bytes > maxFormBytes) return null;
    chunks.push(chunk);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8')).get('password');
}

export function isGameMasterPath(path) {
  return ['/gm.html', '/gm-playtest', '/gm-session', '/gm-logout', '/gm-publish', '/gm.css', '/game/gm.mjs', '/game/gm-entry.mjs'].includes(path);
}

export function createGameMasterAuth({
  password, secureCookie = false, store = createMemoryStore(),
  unavailable = 'Game Master is locked until the server password is configured.',
}) {
  const expected = password ? digest(password) : null;
  const configured = Boolean(expected && store);
  const cookie = (value, seconds) => `${sessionCookie}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${seconds}${secureCookie ? '; Secure' : ''}`;

  async function handle(request, url, client) {
    const path = url.pathname;
    const editor = path === '/gm.html';
    const logout = path === '/gm-logout';
    const session = path === '/gm-session';
    const publish = path === '/gm-publish';
    const preview = path === '/gm-playtest' || (['/', '/index.html'].includes(path) && url.searchParams.has('playtest'));
    if (!isGameMasterPath(path) && !preview) return null;
    const token = request.headers.get('cookie')?.match(/(?:^|;\s*)hollow_lantern_gm=([a-f0-9]{64})(?:;|$)/)?.[1];

    try {
      if (publish && request.method === 'POST') {
        if (request.headers.get('sec-fetch-site') === 'cross-site') return reply(request, 403, {}, 'Open Game Master from the game.');
        if (configured && token && await store.hasSession(token)) return null;
        return reply(request, 401, {}, 'Game Master sign-in required');
      }
      if (request.method === 'POST' && (editor || logout)) {
        if (request.headers.get('sec-fetch-site') === 'cross-site') {
          return reply(request, 403, {}, 'Open Game Master from the game.');
        }
        if (logout) {
          if (token && configured) await store.deleteSession(token);
          const headers = { 'Set-Cookie': cookie('', 0) };
          return request.headers.get('x-hollow-lantern-request') === 'sign-out'
            ? reply(request, 204, { ...headers, 'X-Hollow-Lantern-Signed-Out': 'yes' })
            : reply(request, 303, { ...headers, Location: '/' });
        }
        if (!configured) return passwordPage(request, 503, unavailable, false);

        // Reserve a slot before reading the request so concurrent attempts count too.
        const retry = await store.nextAttempt(client, 5, 60);
        if (retry > 0) {
          return passwordPage(request, 429, 'Too many attempts. Wait a minute and try again.', true, { 'Retry-After': retry });
        }
        const submitted = await readPassword(request);
        if (submitted === null || !timingSafeEqual(digest(submitted), expected)) {
          return passwordPage(request, 401, 'That password didn’t match. Try again.', true);
        }
        const nextToken = randomBytes(32).toString('hex');
        if (token) await store.deleteSession(token);
        await Promise.all([store.saveSession(nextToken, sessionSeconds), store.resetAttempts(client)]);
        const scene = url.searchParams.get('scene');
        const destination = scene ? `/gm.html?scene=${encodeURIComponent(scene)}` : '/gm.html';
        return reply(request, 303, { Location: destination, 'Set-Cookie': cookie(nextToken, sessionSeconds) });
      }

      if (!['GET', 'HEAD'].includes(request.method) || logout) {
        return reply(request, 405, { Allow: logout ? 'POST' : editor ? 'GET, HEAD, POST' : 'GET, HEAD' });
      }
      if (editor && (!configured || url.searchParams.has('unlock'))) {
        return passwordPage(request, configured ? 200 : 503, configured ? '' : unavailable, configured);
      }
      const authenticated = Boolean(configured && token && await store.hasSession(token));
      if (session) return authenticated
        ? reply(request, 204, { 'X-Hollow-Lantern-Session': 'active' })
        : reply(request, 401, {});
      if (authenticated) return null;
      if (editor) return passwordPage(request, 200, '', true);
      if (preview) return reply(request, 303, { Location: '/gm.html' });
      return reply(request, 401, {}, 'Game Master sign-in required');
    } catch {
      return editor
        ? passwordPage(request, 503, 'Game Master storage is unavailable. Try again shortly.', configured)
        : reply(request, 503, {}, 'Game Master storage is unavailable.');
    }
  }

  return { configured, handle };
}
