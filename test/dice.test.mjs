import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeDraft, createDraft } from '../game/draft.mjs';
import { advance, choicesFor, decodeSave, newGame } from '../game/engine.mjs';
import { winningFaces } from '../game/dice.mjs';

const { scenes, clues } = createDraft();
function act(state, type, faces = [], keep) {
  const random = () => {
    assert.ok(faces.length, 'Only the expected dice are rolled');
    return (faces.shift() - 0.5) / 6;
  };
  const result = advance(state, { type, index: 0, keep }, random, scenes, clues);
  assert.equal(faces.length, 0);
  return result;
}

test('A paid roll waits for a decision and cashing out settles it only once', () => {
  const start = newGame('dice');
  const { state: hand } = act(start, 'roll', [6, 1]);
  assert.equal(hand.coins, 10);
  assert.equal(hand.dice.payout, null);
  assert.equal(choicesFor(hand, scenes).length, 0);
  assert.equal(act(hand, 'choose').state, hand);
  assert.equal(act(hand, 'roll').state, hand);
  const loaded = decodeSave(JSON.stringify(hand), scenes);
  const { state: banked } = act(loaded, 'cash-out');
  assert.equal(banked.coins, 14);
  assert.equal(act(banked, 'cash-out').state, banked);
  assert.equal(act(banked, 'press-dice', [], 0).state, banked);
  assert.equal(act(banked, 'choose').state.dice, null);

  const { state: low } = act(start, 'roll', [3, 1]);
  assert.equal(act(low, 'cash-out').state.coins, 11);
  assert.equal(act({ ...start, coins: 1 }, 'roll').state.coins, 1);
  assert.equal(act(newGame(), 'roll').state.dice, null);
});

test('Pressing rerolls only the unkept die and the shown odds match every face', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(winningFaces), [0, 0, 1, 2, 3, 4]);
  const { state: hand } = act(newGame('dice'), 'roll', [1, 6]);
  assert.equal(act(hand, 'press-dice', [], 0).state, hand);
  const win = act(hand, 'press-dice', [3], 1).state;
  assert.deepEqual(win.dice.faces, [3, 6]);
  assert.equal(win.coins, 17);
  const loss = act(hand, 'press-dice', [2], 1).state;
  assert.equal(loss.coins, 10);
  assert.equal(loss.dice.payout, 0);
});

test('A losing double can unlock the ledger deduction and the story moment fires once', () => {
  const initial = newGame('dice', ['lantern-ledger-entry']);
  const { state: hand } = act(initial, 'roll', [3, 2]);
  const loss = act(hand, 'press-dice', [3], 0);
  assert.equal(loss.state.dice.payout, 0);
  assert.equal(loss.foundClue, true);
  assert.equal(loss.state.dice.overheard, true);
  assert.equal(loss.state.flags['lantern-echo-coin'], true);
  assert.match(loss.state.journal[0], /One for the door/);
  const { state: solved } = advance(loss.state, {
    type: 'connect', evidence: ['lantern-echo-coin', 'lantern-ledger-entry'],
  }, Math.random, scenes, clues);
  assert.ok(choicesFor(solved, scenes).some(choice => choice.to === 'lantern-debt-story'));
  assert.equal(act(solved, 'roll', [5, 5]).foundClue, false);
});

test('Old results keep their settled balance, and removed tables return a pending stake', () => {
  const start = newGame('dice');
  const old = decodeSave(JSON.stringify({ ...start, dice: [6, 6], coins: 14 }), scenes);
  assert.equal(old.coins, 14);
  assert.equal(old.dice, null);
  const { state: hand } = act(start, 'roll', [1, 6]);
  const changed = decodeSave(JSON.stringify(hand), { ...scenes, dice: { ...scenes.dice, encounter: '' } });
  assert.equal(changed.coins, start.coins);
  assert.equal(changed.dice, null);
});

test('The dice rules update bundled prose in existing drafts and preserve authored prose', () => {
  const draft = createDraft();
  draft.scenes.dice.paragraphs = [
    'A boy empties a pair of bone dice into your palm. “Two copper to roll. Throw seven or higher and I’ll give you four back. If you hear your name on the dice, keep it to yourself.”',
    'A new paragraph written in Game Master.',
  ];
  const updated = decodeDraft(JSON.stringify(draft));
  assert.match(updated.scenes.dice.paragraphs[0], /Make nine/);
  assert.equal(updated.scenes.dice.paragraphs[1], draft.scenes.dice.paragraphs[1]);
});
