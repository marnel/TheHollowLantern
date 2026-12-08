import assert from 'node:assert/strict';
import { test } from 'node:test';
import { advance, newGame } from '../game/engine.mjs';

const act = (state, move) => advance(state, { type: 'combat', move });

test('Combat cues report impact, guard and item effects from the resolved turn', () => {
  const start = newGame('combat');
  const strike = act(start, 'strike');
  assert.equal(strike.state.health, 25);
  assert.equal(strike.state.fight.health, 24);
  assert.deepEqual(strike.combat, {
    move: 'strike', damage: 6, healing: 0, retaliation: { id: 'shadow-sweep', name: 'Shadow sweep', damage: 5 },
  });
  assert.equal(start.health, 30);

  const guard = act(strike.state, 'guard');
  assert.equal(guard.state.health, 23);
  assert.equal(guard.combat.retaliation.id, 'bell-strike');
  assert.equal(guard.combat.retaliation.damage, 2);
  assert.equal(act(start, 'guard').combat.retaliation.damage, 0);

  const tonic = act(guard.state, 'tonic');
  assert.equal(tonic.combat.healing, 7);
  assert.equal(tonic.state.items.tonic, 0);
  assert.equal(tonic.state.health, 25);

  const salt = act({ ...guard.state, items: { ...guard.state.items, salt: 1 } }, 'salt');
  assert.equal(salt.combat.damage, 4);
  assert.equal(salt.combat.retaliation, null);
  assert.equal(salt.state.health, guard.state.health);
});

test('Finishing blows skip retaliation, and defeat carries the final impact', () => {
  const start = newGame('combat');
  start.fight.health = 3;
  const victory = act(start, 'spark');
  assert.equal(victory.combat.damage, 3);
  assert.equal(victory.combat.retaliation, null);
  assert.equal(victory.combat.outcome, 'victory');
  assert.equal(victory.state.scene, 'bell');
  assert.equal(victory.state.mana, 11);
  assert.equal(victory.state.coins, 17);

  const guarded = act({ ...start, health: 2 }, 'guard');
  assert.equal(guarded.state.scene, 'combat');
  const fallen = act({ ...start, health: 2, fight: { ...start.fight, health: 20 } }, 'strike');
  assert.equal(fallen.combat.retaliation.damage, 2);
  assert.equal(fallen.combat.outcome, 'defeat');
  assert.equal(fallen.state.scene, 'fallen');
});
