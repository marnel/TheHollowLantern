import { readFile } from 'node:fs/promises';
import { isGameMasterPath } from './gm-auth.mjs';
import { publishPath, storyPath, storyResponse } from './story-publishing.mjs';

export const publicFiles = new Map([
  ['/index.html', 'text/html; charset=utf-8'],
  ['/styles.css', 'text/css; charset=utf-8'],
  ['/battle.css', 'text/css; charset=utf-8'],
  ['/map.css', 'text/css; charset=utf-8'],
  ['/assets/vesper-hollow.jpg', 'image/jpeg'],
  ['/assets/wanderer-battle.png', 'image/png'],
  ['/assets/bellwarden-battle.png', 'image/png'],
  ['/assets/wanderer-strike.png', 'image/png'],
  ['/assets/bellwarden-strike.png', 'image/png'],
  ['/game/app.mjs', 'text/javascript; charset=utf-8'],
  ['/game/battle.mjs', 'text/javascript; charset=utf-8'],
  ['/game/dice.mjs', 'text/javascript; charset=utf-8'],
  ['/game/draft.mjs', 'text/javascript; charset=utf-8'],
  ['/game/engine.mjs', 'text/javascript; charset=utf-8'],
  ['/game/lantern.mjs', 'text/javascript; charset=utf-8'],
  ['/game/atlas.mjs', 'text/javascript; charset=utf-8'],
  ['/game/map-view.mjs', 'text/javascript; charset=utf-8'],
  ['/game/story.mjs', 'text/javascript; charset=utf-8'],
]);
const files = new Map([
  ...publicFiles,
  ['/gm.html', 'text/html; charset=utf-8'],
  ['/gm.css', 'text/css; charset=utf-8'],
  ['/game/gm-entry.mjs', 'text/javascript; charset=utf-8'],
  ['/game/gm.mjs', 'text/javascript; charset=utf-8'],
]);

export async function gameResponse(request, auth, url, client = 'unknown', store) {
  const response = await auth.handle(request, url, client);
  if (response) return response;
  if ([storyPath, publishPath].includes(url.pathname)) return storyResponse(request, url.pathname, store);
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  const privatePage = isGameMasterPath(url.pathname) || url.searchParams.has('playtest');
  const path = ['/', '/gm-playtest'].includes(url.pathname) ? '/index.html' : url.pathname;
  const type = files.get(path);
  if (!type) return new Response('Not found', { status: 404 });

  try {
    const data = await readFile(new URL(`.${path}`, import.meta.url));
    const headers = { 'Content-Type': type, 'Content-Length': data.length };
    if (privatePage) headers['Cache-Control'] = 'no-store';
    return new Response(request.method === 'HEAD' ? null : data, { headers });
  } catch {
    return new Response('Unable to read the game file', { status: 500 });
  }
}
