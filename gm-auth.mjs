import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const sessionCookie = 'hollow_lantern_gm';
const sessionSeconds = 8 * 60 * 60;
const attemptWindow = 60_000;
const maxAttempts = 5;
const maxFormBytes = 8192;
const pageHeaders = {
  'Cache-Control': 'no-store',
  'Content-Type': 'text/html; charset=utf-8',
  'Content-Security-Policy': "default-src 'none'; style-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
};

function digest(value) {
  return createHash('sha256').update(value).digest();
}

function tokenFrom(request) {
  return request.headers.cookie?.match(/(?:^|;\s*)hollow_lantern_gm=([a-f0-9]{64})(?:;|$)/)?.[1];
}

function reply(request, response, status, headers, body) {
  response.writeHead(status, { 'Cache-Control': 'no-store', ...headers });
  response.end(request.method === 'HEAD' ? undefined : body);
}

function passwordPage(request, response, status, message, configured, headers) {
  reply(request, response, status, { ...pageHeaders, ...headers }, `<!doctype html>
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
  let bytes = 0;
  const chunks = [];
  // Keep the response writable if the submitted form exceeds the size limit.
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > maxFormBytes) {
      request.resume();
      return null;
    }
    chunks.push(chunk);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8')).get('password');
}

export function createGameMasterAuth({ password, secureCookie = false }) {
  const expected = password ? digest(password) : null;
  const sessions = new Map();
  const failedAttempts = new Map();
  const configured = Boolean(expected);
  const unavailable = 'Game Master is locked until the server password is configured.';
  const cookie = (value, seconds) => `${sessionCookie}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${seconds}${secureCookie ? '; Secure' : ''}`;

  setInterval(() => {
    const now = Date.now();
    for (const [token, expiry] of sessions) if (expiry <= now) sessions.delete(token);
    for (const [client, attempt] of failedAttempts) if (attempt.until <= now) failedAttempts.delete(client);
  }, attemptWindow).unref();

  function authenticated(request) {
    return (sessions.get(tokenFrom(request)) ?? 0) > Date.now();
  }

  async function handle(request, response, url) {
    const path = url.pathname;
    const editor = path === '/gm.html';
    const logout = path === '/gm-logout';
    const session = path === '/gm-session';
    const editorAsset = path === '/gm.css' || path === '/game/gm.mjs' || path === '/game/gm-entry.mjs';
    const preview = ['/', '/index.html'].includes(path) && url.searchParams.has('playtest');
    if (!editor && !logout && !session && !editorAsset && !preview) return false;

    if (request.method === 'POST' && (editor || logout)) {
      if (request.headers['sec-fetch-site'] === 'cross-site') {
        reply(request, response, 403, {}, 'Open Game Master from the game.');
        return true;
      }
      if (logout) {
        sessions.delete(tokenFrom(request));
        const expiredCookie = { 'Set-Cookie': cookie('', 0) };
        if (request.headers['x-hollow-lantern-request'] === 'sign-out') {
          reply(request, response, 204, { ...expiredCookie, 'X-Hollow-Lantern-Signed-Out': 'yes' });
        } else {
          reply(request, response, 303, { ...expiredCookie, Location: '/' });
        }
        return true;
      }
      if (!configured) {
        passwordPage(request, response, 503, unavailable, false);
        return true;
      }
      const client = request.socket.remoteAddress;
      const now = Date.now();
      let attempt = failedAttempts.get(client);
      if (!attempt || attempt.until <= now) {
        attempt = { count: 0, until: now + attemptWindow };
        failedAttempts.set(client, attempt);
      }
      if (attempt.count >= maxAttempts) {
        const retry = Math.max(1, Math.ceil((attempt.until - now) / 1000));
        passwordPage(request, response, 429, 'Too many attempts. Wait a minute and try again.', true, { 'Retry-After': retry });
        return true;
      }

      // Count in-progress requests too, so sending several together cannot bypass the limit.
      attempt.count += 1;
      const submitted = await readPassword(request);
      if (submitted === null || !timingSafeEqual(digest(submitted), expected)) {
        passwordPage(request, response, 401, 'That password didn’t match. Try again.', true);
        return true;
      }

      failedAttempts.delete(client);
      sessions.delete(tokenFrom(request));
      const token = randomBytes(32).toString('hex');
      sessions.set(token, Date.now() + sessionSeconds * 1000);
      const scene = url.searchParams.get('scene');
      const destination = scene ? `/gm.html?scene=${encodeURIComponent(scene)}` : '/gm.html';
      reply(request, response, 303, { Location: destination, 'Set-Cookie': cookie(token, sessionSeconds) });
      return true;
    }

    if (!['GET', 'HEAD'].includes(request.method) || logout) {
      reply(request, response, 405, { Allow: logout ? 'POST' : editor ? 'GET, HEAD, POST' : 'GET, HEAD' });
      return true;
    }
    if (session) {
      if (authenticated(request)) reply(request, response, 204, { 'X-Hollow-Lantern-Session': 'active' });
      else reply(request, response, 401, {});
      return true;
    }
    if (editor && url.searchParams.has('unlock')) {
      passwordPage(request, response, configured ? 200 : 503, configured ? '' : unavailable, configured);
      return true;
    }
    if (authenticated(request)) {
      response.setHeader('Cache-Control', 'no-store');
      return false;
    }
    if (editor) passwordPage(request, response, configured ? 200 : 503, configured ? '' : unavailable, configured);
    else if (preview) reply(request, response, 303, { Location: '/gm.html' });
    else reply(request, response, 401, {}, 'Game Master sign-in required');
    return true;
  }

  return { configured, handle };
}
