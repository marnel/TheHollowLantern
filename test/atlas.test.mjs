import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapForPlayer } from '../game/atlas.mjs';
import { checkDraft, createDraft, decodeDraft, storyModule } from '../game/draft.mjs';
import { advance, choicesFor, decodeSave, newGame } from '../game/engine.mjs';
import { scenes as originalScenes } from '../game/story.mjs';

test('The map follows story movement, conceals the arch until the river clue, and survives a reload', () => {
  const { scenes, clues, map } = createDraft();
  const explore = state => mapForPlayer(map, state);
  const choose = (state, to) => advance(state, {
    type: 'choose', index: choicesFor(state, scenes).findIndex(choice => choice.to === to),
  }, Math.random, scenes, clues).state;
  const legacy = newGame();
  delete legacy.visitedScenes;
  const start = decodeSave(JSON.stringify(legacy), scenes);
  assert.deepEqual(explore(start).areas, ['hollow']);
  const river = choose(start, 'river');
  assert.equal(explore(river).visible.has('arch'), false);
  const square = decodeSave(JSON.stringify(choose(river, 'square')), scenes);
  assert.equal(explore(square).current, 'square');
  assert.equal(explore(square).visible.has('arch'), true);
  assert.deepEqual([...explore(square).visited], ['gate', 'river', 'square']);
  const fight = advance(square, { type: 'choose', index: 0 }, Math.random, scenes, clues).state;
  fight.fight.health = 3;
  const { state: entry } = advance(fight, { type: 'combat', move: 'strike' }, Math.random, scenes, clues);
  assert.deepEqual(explore(entry).areas, ['hollow', 'tower']);
  assert.equal(explore(entry).visible.has('chamber'), false);
  const stairs = choose(entry, 'tower-stairs');
  assert.equal(explore(stairs).visible.has('chamber'), true);
  assert.equal(explore(stairs).visited.has('chamber'), false);
  assert.equal(explore(choose(stairs, 'bell')).current, 'chamber');
  assert.equal(choose({ ...square, flags: { ...square.flags, notice: true } }, 'tower-entry').scene, 'tower-entry');
});

test('Older drafts keep authored prose, and the map validates and round-trips through exports', async () => {
  const scenes = structuredClone(originalScenes);
  scenes.bell.paragraphs = ['An authored paragraph.'];
  const draft = decodeDraft(JSON.stringify({ version: 2, scenes, clues: {} }));
  assert.deepEqual(draft.scenes.bell.paragraphs, ['An authored paragraph.']);
  draft.map.locations.gate.x = 25.5;
  const encoded = Buffer.from(storyModule(draft)).toString('base64');
  assert.deepEqual((await import(`data:text/javascript;base64,${encoded}`)).atlas, draft.map);
  assert.deepEqual(decodeDraft(JSON.stringify(draft)), draft);
  assert.deepEqual(checkDraft(draft), []);
  draft.map.routes['river-arch'].requires = 'missing-clue';
  assert.ok(checkDraft(draft).some(issue => issue.message.includes('missing-clue')));
  draft.map.locations.gate.x = 101;
  assert.throws(() => decodeDraft(JSON.stringify(draft)), /valid Hollow Lantern map/);
});
