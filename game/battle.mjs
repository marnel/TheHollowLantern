import { bellwardenHealth, limits } from './engine.mjs';

function battleHealth(side, name, health, max) {
  return `<div class="battle-vitals battle-vitals--${side}" data-vitals="${side}">
    <div class="battle-vitals-row"><span>${name}</span><span class="battle-health"><b>${health}</b> / ${max}</span></div>
    <meter min="0" max="${max}" value="${health}" aria-label="${name} health"></meter>
  </div>`;
}

export function renderBattlefield(state) {
  return `<div class="battlefield">
    <div class="battle-hud">
      ${battleHealth('player', 'The Wanderer', state.health, limits.health)}
      ${battleHealth('foe', 'Bellwarden’s shadow', state.fight.health, bellwardenHealth)}
    </div>
    <div class="battle-stage" aria-hidden="true">
      <div class="battle-floor"></div>
      <div class="fighter fighter--player" data-fighter="player">
        <img class="fighter-idle" src="./assets/wanderer-battle.png" alt="" draggable="false">
        <img class="fighter-strike" src="./assets/wanderer-strike.png" alt="" draggable="false">
      </div>
      <div class="fighter fighter--foe" data-fighter="foe">
        <img class="fighter-idle" src="./assets/bellwarden-battle.png" alt="" draggable="false">
        <img class="fighter-strike" src="./assets/bellwarden-strike.png" alt="" draggable="false">
      </div>
    </div>
    <div class="battle-phase"><span>Turn ${state.fight.turn + 1}</span><strong data-battle-phase>Your turn</strong></div>
  </div>`;
}

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const moveTo = (x, y = 0, scale = 1) => `translate(${x}px, ${y}px) scale(${scale})`;

function animate(element, keyframes, duration) {
  return element.animate(keyframes, { duration, easing: 'ease-in-out' }).finished;
}

async function lunge(fighter, distance, duration, heavy = false) {
  const motion = animate(fighter, [
    { transform: moveTo(0) },
    { transform: moveTo(distance * -.12, 3, .97), offset: .19 },
    { transform: moveTo(distance, heavy ? -10 : -4, 1.05), offset: .5 },
    { transform: moveTo(distance * .89), offset: .65 },
    { transform: moveTo(0) },
  ], duration);
  const pose = fighter.querySelector('.fighter-strike');
  await pause(duration * .29);
  if (pose.complete && pose.naturalWidth) fighter.dataset.pose = 'strike';
  try {
    await motion;
  } finally {
    delete fighter.dataset.pose;
  }
}

function recoil(fighter, side) {
  const distance = side === 'player' ? -12 : 12;
  return animate(fighter, [
    { transform: moveTo(0) },
    { transform: moveTo(distance, -4, .95), filter: 'brightness(1.65)', offset: .3 },
    { transform: moveTo(distance * -.25), offset: .68 },
    { transform: moveTo(0) },
  ], 245);
}

async function effect(stage, side, kind, keyframes, duration, text = '') {
  const item = document.createElement('span');
  item.className = 'battle-effect';
  item.dataset.target = side;
  item.dataset.effect = kind;
  item.textContent = text;
  stage.append(item);
  try {
    await animate(item, keyframes, duration);
  } finally {
    item.remove();
  }
}

const burst = (stage, side, kind, duration = 305) => effect(stage, side, kind, [
  { opacity: 0, scale: '.35' },
  { opacity: 1, scale: '1', offset: .26 },
  { opacity: 0, scale: '1.42' },
], duration);

function changeHealth(field, stage, side, amount, label) {
  const vitals = field.querySelector(`[data-vitals="${side}"]`);
  const meter = vitals.querySelector('meter');
  meter.value += amount;
  vitals.querySelector('b').textContent = meter.value;
  return effect(stage, side, amount > 0 ? 'healing-number' : 'damage-number', [
    { opacity: 0, translate: '0 7px' },
    { opacity: 1, translate: '0 -10px', offset: .24 },
    { opacity: 1, translate: '0 -20px', offset: .61 },
    { opacity: 0, translate: '0 -34px' },
  ], 410, label);
}

async function playerAction(field, stage, player, foe, gap, turn) {
  if (turn.move === 'guard') {
    await Promise.all([
      animate(player, [{ transform: moveTo(0) }, { transform: moveTo(2, 5, .94) }, { transform: moveTo(0) }], 300),
      burst(stage, 'player', 'guard', 395),
    ]);
    return;
  }
  if (turn.move === 'tonic') {
    await Promise.all([
      burst(stage, 'player', 'tonic'),
      changeHealth(field, stage, 'player', turn.healing, `+${turn.healing}`),
    ]);
    return;
  }

  const spells = {
    spark: { projectile: 'spark', impact: 'spark-burst' },
    salt: { projectile: 'salt', impact: 'salt-burst' },
  };
  const spell = spells[turn.move];
  const motion = spell
    ? effect(stage, 'player', spell.projectile, [
      { opacity: 0, translate: '0 -5px' },
      { opacity: 1, translate: `${gap * .22}px -18px`, offset: .28 },
      { opacity: 1, translate: `${gap}px 0` },
    ], 260)
    : lunge(player, gap * .73, 455);
  await pause(215);
  await Promise.all([
    motion, burst(stage, 'foe', spell?.impact ?? 'strike'), recoil(foe, 'foe'),
    changeHealth(field, stage, 'foe', -turn.damage, `−${turn.damage}`),
  ]);
}

async function foeAction(field, stage, player, foe, gap, turn) {
  const hit = turn.retaliation;
  const heavy = hit.id === 'bell-strike';
  const attack = lunge(foe, -gap * (heavy ? .68 : .63), heavy ? 485 : 420, heavy);
  await pause(heavy ? 230 : 195);
  const impact = [
    attack, burst(stage, 'player', heavy ? 'bell-strike' : 'shadow-sweep'),
    changeHealth(field, stage, 'player', -hit.damage, hit.damage ? `−${hit.damage}` : 'Blocked'),
  ];
  if (turn.move === 'guard') impact.push(burst(stage, 'player', 'guard'));
  else impact.push(recoil(player, 'player'));
  await Promise.all(impact);
}

export async function animateBattleTurn(field, turn, label) {
  if (!field || !Element.prototype.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const stage = field.querySelector('.battle-stage');
  const player = stage.querySelector('[data-fighter="player"]');
  const foe = stage.querySelector('[data-fighter="foe"]');
  const phase = field.querySelector('[data-battle-phase]');
  const bounds = field.getBoundingClientRect();
  const topInset = Number.parseFloat(getComputedStyle(field).scrollMarginTop);
  if (bounds.top < topInset || bounds.bottom > innerHeight) field.scrollIntoView({ block: 'start' });
  const gap = foe.getBoundingClientRect().left + foe.offsetWidth / 2
    - player.getBoundingClientRect().left - player.offsetWidth / 2;
  phase.textContent = label;
  await playerAction(field, stage, player, foe, gap, turn);

  if (turn.retaliation) {
    phase.textContent = turn.retaliation.name;
    await foeAction(field, stage, player, foe, gap, turn);
  } else if (!turn.outcome) {
    phase.textContent = 'Retaliation interrupted';
    await pause(160);
  }
  if (turn.outcome) {
    phase.textContent = turn.outcome === 'victory' ? 'The shadow dissolves' : 'The keeper calls his shadow back';
    const fallen = turn.outcome === 'victory' ? foe : player;
    await fallen.animate([
      { opacity: 1, transform: moveTo(0) },
      { opacity: 0, transform: moveTo(0, 14, .93) },
    ], { duration: 320, fill: 'forwards' }).finished;
  }
}
