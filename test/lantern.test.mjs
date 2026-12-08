import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkDraft, createDraft, decodeDraft } from '../game/draft.mjs';
import { advance, choicesFor, decodeSave, newGame } from '../game/engine.mjs';
import { scenes } from '../game/story.mjs';

test('Older published chapters gain the optional encounter and keep their custom edits', () => {
  const old = { version: 1, scenes: structuredClone(scenes), clues: {} };
  old.scenes.gate.paragraphs[0] = 'An edited sentence stays here.';
  old.scenes.market.choices[0].label = 'Ask what Oona has for sale';
  const upgraded = decodeDraft(JSON.stringify(old));
  assert.deepEqual(upgraded.scenes.gate, old.scenes.gate);
  assert.deepEqual(upgraded.scenes.market.choices.slice(0, 3), old.scenes.market.choices);
  assert.deepEqual(checkDraft(upgraded), []);
  assert.deepEqual(decodeDraft(JSON.stringify(upgraded)), upgraded);
});

test('The echo and ledger can be connected once and unlock the boy’s story without a roll', () => {
  const { scenes: story, clues } = createDraft();
  const act = (state, event) => advance(state, event, Math.random, story, clues);
  const choose = (state, destination) => act(state, {
    type: 'choose', index: choicesFor(state, story).findIndex(choice => choice.to === destination),
  }).state;
  const connect = state => act(state, {
    type: 'connect', evidence: ['lantern-ledger-entry', 'lantern-echo-coin'],
  });

  const echo = choose(newGame('market'), 'lantern-till-echo');
  assert.equal(connect(echo).state, echo);
  const ledger = choose(echo, 'lantern-debt-ledger');
  const dice = choose(ledger, 'dice');
  assert.equal(choicesFor(dice, story).some(choice => choice.to === 'lantern-debt-story'), false);
  const solved = connect(decodeSave(JSON.stringify(dice), story)).state;
  assert.ok(solved.flags['lantern-coin-debt']);
  assert.equal(solved.journal.length, 3);
  assert.equal(connect(solved).state, solved);
  const conversation = choose(solved, 'lantern-debt-story');
  assert.equal(conversation.scene, 'lantern-debt-story');
  assert.equal(conversation.coins, 12);
  assert.equal(conversation.dice, null);
});
