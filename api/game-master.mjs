import { gameResponse } from '../game-http.mjs';
import { createGameMasterAuth, isGameMasterPath } from '../gm-auth.mjs';
import { createRedisStore } from '../gm-store.mjs';

const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const store = url && token
  ? createRedisStore({ url, token, environment: process.env.VERCEL_ENV || 'production' })
  : null;
const auth = createGameMasterAuth({
  password: process.env.HOLLOW_LANTERN_GM_PASSWORD,
  secureCookie: true,
  store,
  unavailable: 'Game Master is locked until the site owner sets the password and connects Redis in Vercel, then redeploys.',
});

export default {
  fetch(request) {
    const route = new URL(request.url);
    // Vercel can pass the rewritten API URL to the function, so carry the original path in the rewrite.
    const path = isGameMasterPath(route.pathname) ? route.pathname : route.searchParams.get('_lantern_path');
    if (!isGameMasterPath(path)) return new Response('Not found', { status: 404 });
    route.pathname = path;
    return gameResponse(request, auth, route, request.headers.get('x-vercel-forwarded-for') || 'unknown');
  },
};
