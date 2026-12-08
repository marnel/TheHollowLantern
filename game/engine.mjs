import { clues, goods, scenes } from './story.mjs';
import { cashOut, diceResult, diceRules, diceTotal, isDiceRound, winningFaces } from './dice.mjs';
import { diceCoinClue, diceDoorLine } from './lantern.mjs';

export const limits = { health: 30, mana: 16 };
export const bellwardenHealth = 30;
export const saveKey = 'hollow-lantern.v1';

function startFight(state) {
  state.scene = 'combat';
  state.fight = { health: bellwardenHealth, turn: 0, log: 'The shadow prepares to sweep.' };
}

export function newGame(scene = 'gate', flags = []) {
  const state = {
    version: 1, scene, health: limits.health, mana: limits.mana, coins: 12,
    items: { tonic: 1, salt: 0 }, flags: Object.fromEntries(flags.map(flag => [flag, true])), journal: [], fight: null, dice: null,
    visitedScenes: [scene],
  };
  if (scene === 'combat') startFight(state);
  return state;
}

export function decodeSave(raw, story = scenes) {
  const state = JSON.parse(raw);
  const inRange = (value, max) => Number.isSafeInteger(value) && value >= 0 && value <= max;
  if (state?.version !== 1 || typeof state.scene !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(state.scene)
    || !inRange(state.health, limits.health) || !inRange(state.mana, limits.mana)
    || !inRange(state.coins, Number.MAX_SAFE_INTEGER)
    || !Object.keys(goods).every(item => inRange(state.items?.[item], Number.MAX_SAFE_INTEGER))
    || !state.flags || !Array.isArray(state.journal)
    || (state.visitedScenes !== undefined && (!Array.isArray(state.visitedScenes)
      || !state.visitedScenes.every(id => typeof id === 'string' && /^[a-z][a-z0-9-]{0,63}$/.test(id))))
    || !state.journal.every(entry => typeof entry === 'string')
    || (state.scene === 'combat' && (!inRange(state.fight?.health, bellwardenHealth) || state.fight.health === 0
      || !inRange(state.fight.turn, Number.MAX_SAFE_INTEGER) || typeof state.fight.log !== 'string'))
    || (state.diceDoorHeard !== undefined && typeof state.diceDoorHeard !== 'boolean')
    || (state.dice !== null && !(Array.isArray(state.dice)
      ? state.dice.length === 2 && state.dice.every(die => inRange(die, 6) && die >= 1)
      : isDiceRound(state.dice)))) {
    throw new Error('Invalid game save');
  }
  // Legacy dice were already paid out. If an update removes the table, return an unsettled stake.
  if (Array.isArray(state.dice)) state.dice = null;
  if (story[state.scene]?.encounter !== 'dice' || story[state.scene]?.end) {
    if (state.dice?.payout === null) state.coins += diceRules.stake;
    state.dice = null;
  }
  if (!Object.hasOwn(story, state.scene)) {
    return { ...state, scene: 'gate', health: state.health || limits.health, fight: null, dice: null };
  }
  return state;
}

export function choicesFor(state, story = scenes) {
  if (story[state.scene].encounter === 'dice' && state.dice?.payout === null) return [];
  return (story[state.scene].choices ?? []).filter(choice =>
    !choice.requires || knowsClue(state, choice.requires));
}

export function knowsClue(state, id) {
  return Object.hasOwn(state.flags, id) && state.flags[id];
}

export function attackIntent(turn) {
  return turn % 3 === 1
    ? { id: 'bell-strike', name: 'Bell strike', damage: 10 }
    : { id: 'shadow-sweep', name: 'Shadow sweep', damage: 5 };
}

function record(state, flag, entry) {
  if (!state.flags[flag]) state.journal.push(entry);
  state.flags[flag] = true;
}

function noticeDoubles(state, storyClues) {
  if (state.scene !== 'dice' || state.diceDoorHeard || state.dice.faces[0] !== state.dice.faces[1]) return false;
  state.diceDoorHeard = true;
  state.dice.overheard = true;
  if (Object.hasOwn(storyClues, diceCoinClue)) record(state, diceCoinClue, diceDoorLine);
  else state.journal.push(diceDoorLine);
  return true;
}

const choiceActions = {
  learnNotice(state) {
    record(state, 'notice', 'Mara’s notice says a single toll is for the living and two are for the lost. The handwriting may persuade the keeper.');
  },
  learnRiver(state) {
    record(state, 'river', 'I found Mara under the river’s seventh arch. She is trying to keep my name from the bell.');
  },
  passWatch(state) {
    record(state, 'passed', 'The keeper recognized Mara’s words. He opened the tower door himself.');
  },
  closeChapter(state) {
    record(state, 'ended', 'I made my choice at the bell. My first night in Vesper Hollow is over.');
  },
  recover(state) {
    state.health = limits.health;
    state.mana = limits.mana;
  },
  beginFight: startFight,
};

export const storyEffects = {
  learnNotice: 'Record Mara’s notice',
  learnRiver: 'Record the river discovery',
  passWatch: 'Record passing the keeper',
  closeChapter: 'Record finishing the chapter',
  recover: 'Restore health and mana',
  beginFight: 'Start the bellwarden fight',
};

export const storyFlags = {
  notice: 'Mara’s notice', river: 'River discovery', passed: 'Passed the keeper',
  ended: 'Finished the chapter', victory: 'Defeated the bellwarden',
};

export function availableCombatMoves(state) {
  return [
    { id: 'strike', label: 'Strike', detail: 'Deal 6 damage.', glyph: '⚔' },
    { id: 'spark', label: 'Lantern spark', detail: 'Deal 11 damage · 5 mana', glyph: '✧', disabled: state.mana < 5 },
    { id: 'guard', label: 'Guard', detail: 'Reduce damage by 8 · regain 4 mana', glyph: '⬡' },
    { id: 'tonic', label: 'Drink tonic', detail: `${state.items.tonic} left · heal up to 12`, glyph: '♥', disabled: !state.items.tonic || state.health === limits.health },
    { id: 'salt', label: 'Throw bell salt', detail: `${state.items.salt} left · deal 4 and stop the next attack`, glyph: '◇', disabled: !state.items.salt },
  ];
}

function fightTurn(state, move, victoryTo) {
  const { fight } = state;
  const previousHealth = state.health;
  let damage = 0;
  const intent = attackIntent(fight.turn);
  let incoming = intent.damage;
  let log;
  switch (move) {
    case 'strike':
      damage = 6;
      log = 'Your blade cuts through the shadow.';
      break;
    case 'spark':
      state.mana -= 5;
      damage = 11;
      log = 'A lantern spark tears a hole in the shadow.';
      break;
    case 'guard':
      state.mana = Math.min(limits.mana, state.mana + 4);
      incoming = Math.max(0, incoming - 8);
      log = 'You brace and catch your breath.';
      break;
    case 'tonic':
      state.items.tonic -= 1;
      state.health = Math.min(limits.health, state.health + 12);
      log = 'The redroot warms you from within.';
      break;
    case 'salt':
      state.items.salt -= 1;
      damage = 4;
      incoming = 0;
      log = 'The salt scatters the shadow’s attack.';
      break;
  }
  const combat = { move, damage: Math.min(fight.health, damage), healing: state.health - previousHealth, retaliation: null };
  fight.health -= combat.damage;
  if (fight.health === 0) {
    state.coins += 5;
    state.fight = null;
    state.scene = victoryTo;
    record(state, 'victory', 'I broke the keeper’s shadow. He left five copper on the stairs and held the door for me.');
    return { message: 'The shadow dissolves. You gain 5 copper.', combat: { ...combat, outcome: 'victory' } };
  }
  if (move !== 'salt') combat.retaliation = { ...intent, damage: Math.min(state.health, incoming) };
  state.health -= combat.retaliation?.damage ?? 0;
  if (state.health === 0) {
    state.fight = null;
    state.scene = 'fallen';
    return { message: 'The keeper calls his shadow back.', combat: { ...combat, outcome: 'defeat' } };
  }
  fight.turn += 1;
  fight.log = `${log} ${incoming ? `${intent.name} deals ${incoming} damage.` : 'You take no damage.'}`;
  return { message: fight.log, combat };
}

export function advance(current, event, random = Math.random, story = scenes, storyClues = clues) {
  const state = structuredClone(current);
  let message = '';
  let foundClue = false;
  let combat;
  const reject = () => ({ state: current, message: '' });
  switch (event.type) {
    case 'choose': {
      const choice = choicesFor(state, story)[event.index];
      if (!choice) return reject();
      if (choice.action) choiceActions[choice.action](state);
      if (choice.grant && Object.hasOwn(storyClues, choice.grant)) {
        const clue = storyClues[choice.grant];
        foundClue = !knowsClue(state, choice.grant);
        record(state, choice.grant, clue.journal || clue.name);
        if (foundClue) message = `Clue recorded. ${clue.name}`;
      }
      if (choice.to) state.scene = choice.to;
      break;
    }
    case 'connect': {
      if (!Array.isArray(event.evidence) || event.evidence.length !== 2 || new Set(event.evidence).size !== 2
        || !event.evidence.every(id => Object.hasOwn(storyClues, id) && knowsClue(state, id))) return reject();
      const match = Object.entries(storyClues).find(([id, clue]) =>
        !knowsClue(state, id) && clue.sources?.every(source => event.evidence.includes(source)));
      if (!match) return reject();
      const [id, clue] = match;
      record(state, id, clue.journal || clue.name);
      message = `Evidence connected. ${clue.journal || clue.name}`;
      break;
    }
    case 'buy': {
      if (story[state.scene].encounter !== 'shop' || !Object.hasOwn(goods, event.item)) return reject();
      const item = goods[event.item];
      if (state.coins < item.price) return reject();
      state.coins -= item.price;
      state.items[event.item] += 1;
      message = `Purchased ${item.name.toLowerCase()}.`;
      break;
    }
    case 'roll':
    case 'cash-out':
    case 'press-dice': {
      if (story[state.scene].encounter !== 'dice' || story[state.scene].end) return reject();
      const pending = state.dice?.payout === null;
      const roll = () => 1 + Math.floor(random() * 6);
      if (event.type === 'roll') {
        if (pending || state.coins < diceRules.stake) return reject();
        state.coins -= diceRules.stake;
        state.dice = { faces: [roll(), roll()], payout: null, kept: null, overheard: false };
        foundClue = noticeDoubles(state, storyClues);
      } else {
        if (!pending) return reject();
        if (event.type === 'cash-out') {
          state.dice.payout = cashOut(state.dice);
        } else {
          const { keep } = event;
          if (![0, 1].includes(keep) || !winningFaces(state.dice.faces[keep])) return reject();
          state.dice.kept = keep;
          state.dice.faces[1 - keep] = roll();
          state.dice.payout = diceTotal(state.dice) >= diceRules.pressTarget ? diceRules.pressPrize : 0;
          foundClue = noticeDoubles(state, storyClues);
        }
        state.coins += state.dice.payout;
      }
      message = diceResult(state.dice) + (foundClue ? ` ${diceDoorLine}` : '');
      break;
    }
    case 'combat': {
      if (state.scene !== 'combat' || !availableCombatMoves(state).some(move => move.id === event.move && !move.disabled)) return reject();
      ({ message, combat } = fightTurn(state, event.move, story.combat.victoryTo || 'bell'));
      break;
    }
    case 'heal':
      if (!state.items.tonic || state.health === limits.health || ['combat', 'fallen'].includes(state.scene) || story[state.scene].end) return reject();
      state.items.tonic -= 1;
      state.health = Math.min(limits.health, state.health + 12);
      message = `Redroot tonic used. Health is ${state.health} out of ${limits.health}.`;
      break;
    default:
      return reject();
  }
  if (state.scene !== current.scene) {
    state.dice = null;
    state.visitedScenes = [...new Set([...(state.visitedScenes ?? []), current.scene, state.scene])];
  }
  return combat ? { state, message, combat } : { state, message, foundClue };
}
