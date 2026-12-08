import { createHash } from 'node:crypto';

export function createMemoryStore() {
  const sessions = new Map();
  const attempts = new Map();
  let published = null;

  setInterval(() => {
    const now = Date.now();
    for (const [token, expiry] of sessions) if (expiry <= now) sessions.delete(token);
    for (const [client, attempt] of attempts) if (attempt.until <= now) attempts.delete(client);
  }, 60_000).unref();

  return {
    readStory: () => published,
    publishStory(expectedRevision, next) {
      if ((published?.revision ?? null) !== expectedRevision) return false;
      published = structuredClone(next);
      return true;
    },
    hasSession: token => (sessions.get(token) ?? 0) > Date.now(),
    saveSession: (token, seconds) => sessions.set(token, Date.now() + seconds * 1000),
    deleteSession: token => sessions.delete(token),
    resetAttempts: client => attempts.delete(client),
    nextAttempt(client, limit, seconds) {
      const now = Date.now();
      let attempt = attempts.get(client);
      if (!attempt || attempt.until <= now) {
        attempt = { count: 0, until: now + seconds * 1000 };
        attempts.set(client, attempt);
      }
      attempt.count += 1;
      return attempt.count > limit ? Math.ceil((attempt.until - now) / 1000) : 0;
    },
  };
}

const countAttempt = `
  local count = redis.call('INCR', KEYS[1])
  if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[2]) end
  if count > tonumber(ARGV[1]) then return math.max(1, redis.call('TTL', KEYS[1])) end
  return 0
`;

const replaceStory = `
  local current = redis.call('GET', KEYS[1])
  local revision = current and cjson.decode(current).revision or ''
  if revision ~= ARGV[1] then return 0 end
  redis.call('SET', KEYS[1], ARGV[2])
  return 1
`;

export function createRedisStore({ url, token, environment }) {
  async function command(...args) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error('Game Master storage request failed');
    const result = await response.json();
    if (!Object.hasOwn(result, 'result')) throw new Error('Game Master storage returned an invalid result');
    return result.result;
  }

  const prefix = `hollow-lantern:${environment}`;
  const sessionKey = id => `${prefix}:session:${id}`;
  const attemptKey = client => `${prefix}:attempt:${createHash('sha256').update(client).digest('hex')}`;
  const storyKey = `${prefix}:published-story`;
  return {
    readStory: async () => JSON.parse(await command('GET', storyKey)),
    publishStory: async (expectedRevision, next) =>
      await command('EVAL', replaceStory, 1, storyKey, expectedRevision ?? '', JSON.stringify(next)) === 1,
    hasSession: async id => await command('GET', sessionKey(id)) === '1',
    saveSession: (id, seconds) => command('SET', sessionKey(id), '1', 'EX', seconds),
    deleteSession: id => command('DEL', sessionKey(id)),
    resetAttempts: client => command('DEL', attemptKey(client)),
    nextAttempt: (client, limit, seconds) => command('EVAL', countAttempt, 1, attemptKey(client), limit, seconds),
  };
}
