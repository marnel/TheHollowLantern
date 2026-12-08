import { randomUUID } from 'node:crypto';
import { checkDraft, createDraft, decodeDraft, isStoryRevision } from './game/draft.mjs';

export const storyPath = '/story.json';
export const publishPath = '/gm-publish';
const maxStoryBytes = 512 * 1024;
const noStore = { 'Cache-Control': 'no-store' };

function json(body, status = 200) {
  return Response.json(body, { status, headers: noStore });
}

async function readPayload(request) {
  if (!request.body) throw new SyntaxError('Missing story');
  let size = 0;
  const chunks = [];
  for await (const chunk of request.body.values({ preventCancel: true })) {
    size += chunk.length;
    if (size > maxStoryBytes) throw new RangeError('Story exceeds the size limit');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export async function storyResponse(request, path, store) {
  if (path === storyPath && ['GET', 'HEAD'].includes(request.method)) {
    try {
      if (!store) throw new Error('Story storage is unavailable');
      const saved = await store.readStory();
      const current = saved
        ? { ...saved, draft: decodeDraft(JSON.stringify(saved.draft)) }
        : { revision: null, publishedAt: null, draft: createDraft() };
      return request.method === 'HEAD' ? new Response(null, { headers: { ...noStore, 'Content-Type': 'application/json' } }) : json(current);
    } catch {
      return json({ error: 'The live story is temporarily unavailable.' }, 503);
    }
  }
  if (path !== publishPath || request.method !== 'POST') {
    return new Response(null, { status: 405, headers: { ...noStore, Allow: path === storyPath ? 'GET, HEAD' : 'POST' } });
  }
  if (!store) return json({ error: 'Publishing is unavailable.' }, 503);
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return json({ error: 'Send a story draft as JSON.' }, 415);
  }
  if (Number(request.headers.get('content-length')) > maxStoryBytes) {
    return json({ error: 'This draft is too large to publish.' }, 413);
  }
  let expectedRevision;
  let draft;
  try {
    const payload = await readPayload(request);
    expectedRevision = payload?.expectedRevision;
    if (!isStoryRevision(expectedRevision)) throw new Error('Invalid base revision');
    const { version, scenes, clues, map } = decodeDraft(JSON.stringify(payload.draft));
    draft = { version, scenes, clues, map };
  } catch (error) {
    return error instanceof RangeError
      ? json({ error: 'This draft is too large to publish.' }, 413)
      : json({ error: 'The submitted draft could not be read.' }, 400);
  }
  const issues = checkDraft(draft);
  if (issues.some(issue => issue.level === 'error')) {
    return json({ error: 'Fix the errors in Story check before publishing.', issues }, 422);
  }
  const next = { revision: randomUUID(), publishedAt: new Date().toISOString(), draft };
  try {
    if (!(await store.publishStory(expectedRevision, next))) {
      return json({ error: 'The live story changed since this draft was started. Export your edits before loading the latest live story.' }, 409);
    }
    return json(next);
  } catch {
    return json({ error: 'The server could not confirm publication. Check the live story before retrying.' }, 503);
  }
}
