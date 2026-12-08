import { advance, attackIntent, availableCombatMoves, choicesFor, decodeSave, knowsClue, limits, newGame, saveKey } from './engine.mjs';
import { goods } from './story.mjs';
import { checkDraft, clueLabels, createDraft, decodeDraft, decodeLiveStory, liveStoryCacheKey, moods, previewKey, readLiveStory } from './draft.mjs';
import { animateBattleTurn, renderBattlefield } from './battle.mjs';
import { mapForPlayer } from './atlas.mjs';
import { renderPlayerMap } from './map-view.mjs';
import { cashOut, diceResult, diceRules, winningFaces } from './dice.mjs';
import { diceDoorLine } from './lantern.mjs';

const story = document.querySelector('#story');
const sidebar = document.querySelector('#sidebar');
const overlay = document.querySelector('#overlay');
const dialogBody = document.querySelector('#dialog-body');
const saveStatus = document.querySelector('#save-status');
const announcer = document.querySelector('#announcer');
const escapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = value => String(value).replace(/[&<>"']/g, character => escapes[character]);
const diceFaces = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

const previewRequested = new URLSearchParams(location.search).has('playtest');
let playtest;
if (previewRequested) {
  setSaveStatus('Playtest unavailable', false);
  try {
    const session = await fetch('./gm-session', { cache: 'no-store', redirect: 'error' });
    if (session.status !== 204 || session.headers.get('X-Hollow-Lantern-Session') !== 'active') throw new Error('Playtest sign-in required');
    const preview = JSON.parse(sessionStorage.getItem(previewKey));
    const draft = decodeDraft(JSON.stringify(preview.draft));
    if (!Object.hasOwn(draft.scenes, preview.start) || checkDraft(draft).some(issue => issue.level === 'error')) throw new Error('Invalid playtest');
    const labels = clueLabels(draft);
    const flags = preview.flags.filter(flag => Object.hasOwn(labels, flag));
    playtest = { draft, start: preview.start, flags };
    const gmLink = document.createElement('a');
    gmLink.className = 'gm-link';
    gmLink.href = `./gm.html?scene=${encodeURIComponent(preview.start)}`;
    gmLink.textContent = 'Back to editor';
    saveStatus.after(gmLink);
    setSaveStatus('Playtest', true);
  } catch {
    // A direct visit or expired preview session leaves the player save untouched.
  }
}
let liveStory;
let liveStoryChecked = false;
if (!previewRequested) {
  try {
    liveStory = await readLiveStory();
    liveStoryChecked = true;
  } catch {
    try {
      liveStory = decodeLiveStory(localStorage.getItem(liveStoryCacheKey));
    } catch {
      // The bundled chapter remains available on static hosts and new offline sessions.
    }
  }
  if (liveStory) {
    try {
      localStorage.setItem(liveStoryCacheKey, JSON.stringify(liveStory));
    } catch {
      // Current story can still be played if browser storage is full or disabled.
    }
  }
}
const activeDraft = playtest?.draft ?? liveStory?.draft ?? createDraft();
const { scenes: activeScenes, clues: activeClues, map } = activeDraft;
let state = freshState();
let popup = '';
let mapArea;
let chapterMessage = '';
let chapterClueFound = false;
let largeType = false;
let autosavePaused = false;
let resolvingBattle = false;
try {
  const saved = previewRequested ? null : localStorage.getItem(saveKey);
  if (saved) {
    const savedScene = JSON.parse(saved)?.scene;
    state = decodeSave(saved, activeScenes);
    if (state.scene !== savedScene) {
      autosavePaused = !liveStoryChecked;
      chapterMessage = autosavePaused
        ? 'Your saved scene is unavailable. Progress in this session will stay separate from your save.'
        : 'Your saved scene was removed from the story. You’re back at the opening with your supplies and discoveries.';
    }
  }
  largeType = localStorage.getItem('hollow-lantern.large-type') === 'true';
  if (!previewRequested) setSaveStatus(autosavePaused ? 'Autosave paused' : 'Autosave on', !autosavePaused);
} catch {
  if (!previewRequested) setSaveStatus('Save could not be loaded', false);
}
document.documentElement.classList.toggle('large-type', largeType);

function setSaveStatus(label, ready) {
  saveStatus.textContent = label;
  saveStatus.classList.toggle('ready', ready);
}

function freshState() {
  return playtest ? newGame(playtest.start, playtest.flags) : newGame();
}

function save() {
  if (previewRequested || autosavePaused) return;
  try {
    localStorage.setItem(saveKey, JSON.stringify(state));
    setSaveStatus('Progress saved', true);
  } catch {
    setSaveStatus('Autosave unavailable', false);
  }
}

function meter(name, glyph, value, max, tone) {
  return `<div class="stat ${tone}"><div class="stat-line"><span><i aria-hidden="true">${glyph}</i>${name}</span>
    <span class="stat-value">${value} <span>/ ${max}</span></span></div>
    <meter min="0" max="${max}" value="${value}" aria-label="${name}">${value} / ${max}</meter></div>`;
}

function renderSidebar() {
  sidebar.innerHTML = `<section class="status-card panel"><h2 class="eyebrow">CHARACTER</h2>
    <div class="identity"><div class="portrait" aria-hidden="true">✦</div><div><h3>The Wanderer</h3><p>Lantern bearer</p></div></div>
    <div class="stats">
      ${meter('Health', '♥', state.health, limits.health, 'health')}
      ${meter('Mana', '✦', state.mana, limits.mana, 'mana')}
    </div>
    <div class="stat-line wallet"><span><i aria-hidden="true">◉</i>Copper</span><span class="stat-value">${state.coins}</span></div>
  </section>
  <section class="quest-card panel"><h2 class="eyebrow"><span aria-hidden="true">◇</span> ${activeScenes[state.scene].end ? 'QUEST COMPLETE' : 'ACTIVE QUEST'}</h2>
    <h3>${activeScenes[state.scene].end ? 'The Last Toll' : 'A Voice in the Mist'}</h3>
    <p>${activeScenes[state.scene].end ? 'You made your choice at the bell.' : 'Find out why Mara’s voice called to you from the bridge.'}</p>
  </section>`;
}

function actionTile({ label, detail, glyph }, id, attribute, key, disabled = false) {
  return `<button class="choice" id="${id}" ${attribute}${disabled ? ' disabled' : ''}>
    <span class="choice-icon" aria-hidden="true">${escape(glyph || '◇')}</span><span class="choice-copy"><strong>${escape(label)}</strong>
    ${detail ? `<span>${escape(detail)}</span>` : ''}</span>${key ? `<kbd aria-hidden="true">${key}</kbd>` : ''}
  </button>`;
}

function encounter(scene, diceMotion) {
  switch (scene.encounter) {
    case 'shop':
      return `<section class="encounter" aria-label="Shop">
        ${Object.entries(goods).map(([id, item]) => actionTile({
          label: `${item.name} · ${item.price} copper`,
          detail: `${item.detail} · ${state.items[id]} owned`, glyph: item.glyph,
        }, `buy-${id}`, `data-buy="${id}"`, null, state.coins < item.price)).join('')}
      </section>`;
    case 'dice': {
      const round = state.dice;
      const pending = round?.payout === null;
      const { stake, cashTarget, cashPrize, pressTarget, pressPrize, refund } = diceRules;
      const hand = round?.faces ?? [1, 1];
      return `<section class="encounter dice-table" aria-label="Dice table">
        <div class="dice" role="img" aria-label="${round ? `Dice show ${hand.join(' and ')}` : 'Ready to roll'}">
          ${hand.map((face, index) => {
            const rolled = diceMotion === 'roll' || (diceMotion === 'press-dice' && index !== round.kept);
            return `<span aria-hidden="true" class="${rolled ? 'rolled' : ''}${index === round?.kept ? ' kept' : ''}">${diceFaces[face - 1]}</span>`;
          }).join('')}
        </div>
        <p class="dice-status">${round ? diceResult(round) : `Roll ${cashTarget} or higher to collect ${cashPrize} copper.`}</p>
        ${round?.overheard ? `<p class="dice-story">${escape(diceDoorLine)}</p>` : ''}
        ${pending ? `
          <button type="button" class="primary" id="cash-dice" data-dice-action="cash-out">${cashOut(round) === refund
            ? `Take ${refund} copper back` : `Collect ${cashPrize} copper`}</button>
          <div class="dice-press" role="group" aria-label="Press your luck">
            <p>Keep one die and reroll the other. Make ${pressTarget} or higher to collect ${pressPrize} copper. Miss and lose the stake.</p>
            <div class="dice-keep">
              ${hand.map((face, index) => {
                const wins = winningFaces(face);
                return `<button type="button" class="primary" id="keep-die-${index}" data-dice-action="press-dice" data-keep="${index}"${wins ? '' : ' disabled'}>
                  <strong>Keep ${index === 0 ? 'left' : 'right'} die (${face})</strong>
                  <span>${wins} in 6 chance</span>
                </button>`;
              }).join('')}
            </div>
          </div>` : `<button type="button" class="primary" id="roll" data-dice-action="roll"${state.coins < stake ? ' disabled' : ''}>
            ${round ? 'Roll again' : 'Roll'} for ${stake} copper</button>
            ${state.coins < stake ? `<p>You need ${stake} copper to play.</p>` : ''}`}
      </section>`;
    }
    case 'combat': {
      const intent = attackIntent(state.fight.turn);
      return `<section class="encounter battle" aria-label="Combat">
        ${renderBattlefield(state)}
        <p class="intent">Next attack · ${intent.name} · ${intent.damage} damage</p>
        <p class="combat-log">${escape(state.fight.log)}</p>
        <div class="moves">${availableCombatMoves(state).map((move, index) =>
          actionTile(move, `move-${move.id}`, `data-move="${move.id}"`, index + 1, move.disabled)).join('')}</div>
      </section>`;
    }
    default:
      return '';
  }
}

function renderStory(diceMotion) {
  const scene = activeScenes[state.scene];
  const choices = choicesFor(state, activeScenes);
  story.innerHTML = `<header class="scene-hero ${Object.hasOwn(moods, scene.mood) ? scene.mood : 'town'}${scene.encounter === 'combat' ? ' battle-scene-hero' : ''}">
    <div class="hero-text"><div class="location"><span aria-hidden="true">${scene.mood === 'echo' ? '✦' : '⌖'}</span> ${scene.mood === 'echo' ? 'Lantern echo · ' : ''}${escape(scene.place)}</div>
    <h1 id="scene-title" tabindex="-1">${escape(scene.title)}</h1></div></header>
    <div class="scene-body">
      <div class="prose">${scene.paragraphs.map(paragraph => `<p>${escape(paragraph)}</p>`).join('')}</div>
      ${encounter(scene, diceMotion)}
      ${chapterMessage && !['combat', 'dice'].includes(scene.encounter) ? `<p class="feedback">${escape(chapterMessage)}</p>` : ''}
      ${chapterClueFound ? '<button type="button" class="gm-link" data-open-evidence>Open journal</button>' : ''}
      ${choices.length ? `<section class="choice-list" aria-labelledby="choice-heading"><h2 id="choice-heading" class="eyebrow">WHAT DO YOU DO?</h2>
        ${choices.map((choice, index) => actionTile(choice, `choice-${index}`, `data-choice="${index}"`, index < 9 ? index + 1 : null)).join('')}</section>` : ''}
      ${scene.end ? '<div class="chapter-end"><p>End of Chapter One</p><button class="primary" data-reset>Play another path</button></div>' : ''}
    </div>`;
}

function renderDialog() {
  const title = document.querySelector('#dialog-title');
  if (popup === 'map') {
    title.textContent = 'Map';
    const exploration = mapForPlayer(map, state);
    if (!exploration.areas.includes(mapArea)) mapArea = map.locations[exploration.current]?.area ?? exploration.areas[0];
    dialogBody.innerHTML = renderPlayerMap(map, exploration, mapArea);
  } else if (popup === 'journal') {
    title.textContent = 'Journal';
    dialogBody.innerHTML = `${evidenceForm()}
      <p class="journal-entry">I heard Mara call to me from the bridge at Vesper Hollow.</p>
      ${state.journal.map(entry => `<p class="journal-entry">${escape(entry)}</p>`).join('')}`;
  } else if (popup === 'inventory') {
    title.textContent = 'Inventory';
    dialogBody.innerHTML = `<p class="inventory-coins">${state.coins} copper</p>
      ${Object.entries(goods).map(([id, item]) => `<div class="inventory-item">
        <div><strong>${item.name} × ${state.items[id]}</strong><p>${item.detail}</p></div>
        ${id === 'tonic' ? `<button class="primary" id="use-tonic" data-heal ${canHeal() ? '' : 'disabled'}>Use</button>` : ''}
      </div>`).join('')}
      ${state.scene === 'combat' ? '<p>Use supplies from the combat controls during a fight.</p>' : ''}
      ${chapterMessage ? `<p class="feedback">${escape(chapterMessage)}</p>` : ''}`;
  } else if (popup === 'settings') {
    title.textContent = 'Settings';
    dialogBody.innerHTML = `<label class="setting"><input type="checkbox" id="large-type" ${largeType ? 'checked' : ''}> Larger story text</label>
      <p>Use the on-screen choices or press the number beside a choice.</p>
      <div class="settings-actions">
        <button class="primary" data-reset>Restart chapter</button>
        <a class="gm-link" href="./gm.html?unlock=1">Game Master</a>
      </div>`;
  } else {
    title.textContent = 'Start over?';
    dialogBody.innerHTML = playtest
      ? '<p>Restart with the same starting scene and clues.</p><button class="primary" data-confirm-reset>Restart playtest</button>'
      : '<p>Starting over replaces this browser’s current save.</p><button class="primary" data-confirm-reset>Start a new game</button>';
  }
}

function evidenceForm() {
  const writtenClues = Object.entries(activeClues);
  const available = writtenClues.filter(([id]) => knowsClue(state, id));
  const pending = writtenClues.some(([id, clue]) => clue.sources && !knowsClue(state, id));
  const feedback = chapterMessage.startsWith('Evidence connected.') ? escape(chapterMessage) : '';
  if (!available.length) return '';
  return `${feedback ? `<p class="evidence-result" tabindex="-1">${feedback}</p>` : ''}
    ${pending ? `<form id="evidence-form">
      <fieldset>
        <legend>Connect evidence</legend>
        <p>${available.length < 2 ? 'Find another clue to make a connection.' : 'Choose two clues that tell you something together.'}</p>
        ${available.map(([id, clue]) => `<label class="evidence-option">
          <input type="checkbox" name="evidence" value="${escape(id)}">
          <span><strong>${escape(clue.name)}</strong>${clue.journal ? `<span>${escape(clue.journal)}</span>` : ''}</span>
        </label>`).join('')}
        <button type="submit" class="primary" disabled>Connect clues</button>
        <p id="evidence-feedback" role="status" hidden></p>
      </fieldset>
    </form>` : ''}`;
}

function canHeal() {
  return state.items.tonic > 0 && state.health < limits.health
    && !['combat', 'fallen'].includes(state.scene) && !activeScenes[state.scene].end;
}

function setActiveView(view) {
  for (const button of document.querySelectorAll('[data-view]')) {
    if (button.dataset.view === view) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
}

function showDialog(view) {
  popup = view;
  overlay.dataset.view = view;
  if (view === 'map') mapArea = undefined;
  setActiveView(['journal', 'inventory', 'map'].includes(view) ? view : 'story');
  renderDialog();
  if (!overlay.open) overlay.showModal();
  else overlay.querySelector('.close').focus();
}

function draw(diceMotion) {
  renderStory(diceMotion);
  renderSidebar();
  if (overlay.open) renderDialog();
}

function focusScene() {
  document.querySelector('#scene-title').focus({ preventScroll: true });
  story.scrollIntoView({ block: 'start' });
}

async function dispatch(event, buttonId) {
  if (resolvingBattle) return;
  const previous = state.scene;
  const result = advance(state, event, Math.random, activeScenes, activeClues);
  if (state === result.state) return;
  state = result.state;
  chapterMessage = result.message;
  chapterClueFound = Boolean(result.foundClue);
  save();
  if (result.combat) {
    resolvingBattle = true;
    const battle = story.querySelector('.battle');
    const label = document.getElementById(buttonId)?.querySelector('strong')?.textContent;
    battle?.setAttribute('aria-busy', 'true');
    for (const move of battle?.querySelectorAll('[data-move]') ?? []) move.disabled = true;
    try {
      await animateBattleTurn(battle?.querySelector('.battlefield'), result.combat, label);
    } catch {
      // The resolved turn still applies if the browser cannot finish a visual effect.
    } finally {
      resolvingBattle = false;
    }
  }
  announcer.textContent = result.message;
  draw(event.type);
  if (previous !== state.scene) {
    focusScene();
  } else if (buttonId) {
    const button = document.getElementById(buttonId);
    const fallback = overlay.open ? overlay.querySelector('.close')
      : story.querySelector('.encounter button:not(:disabled), [data-choice]');
    (button && !button.disabled ? button : fallback)?.focus({ preventScroll: true });
  }
}

overlay.addEventListener('close', () => {
  popup = '';
  setActiveView('story');
});

document.addEventListener('click', event => {
  if (resolvingBattle || (previewRequested && !playtest)) return;
  const button = event.target.closest('button');
  if (!button) return;
  const { view, choice, buy, move, diceAction } = button.dataset;
  if (view === 'story') {
    if (overlay.open) overlay.close();
    focusScene();
  } else if (view) showDialog(view);
  else if (popup === 'map' && button.hasAttribute('data-map-area')) {
    mapArea = button.dataset.mapArea;
    renderDialog();
    dialogBody.querySelector('[data-map-area][aria-pressed="true"]')?.focus();
  }
  else if (button.hasAttribute('data-open-evidence')) showDialog('journal');
  else if (button.id === 'open-settings') showDialog('settings');
  else if (choice !== undefined) dispatch({ type: 'choose', index: Number(choice) }, button.id);
  else if (buy) dispatch({ type: 'buy', item: buy }, button.id);
  else if (move) dispatch({ type: 'combat', move }, button.id);
  else if (diceAction) dispatch({ type: diceAction, keep: Number(button.dataset.keep) }, button.id);
  else if (button.hasAttribute('data-heal')) dispatch({ type: 'heal' }, button.id);
  else if (button.hasAttribute('data-reset')) showDialog('reset');
  else if (button.hasAttribute('data-confirm-reset')) {
    overlay.close();
    state = freshState();
    autosavePaused = false;
    chapterMessage = '';
    chapterClueFound = false;
    save();
    draw();
    focusScene();
  }
});

document.addEventListener('change', event => {
  if (event.target.name === 'evidence') {
    const form = event.target.form;
    const selected = form.querySelectorAll('input:checked').length;
    for (const input of form.querySelectorAll('input:not(:checked)')) input.disabled = selected === 2;
    form.querySelector('button').disabled = selected !== 2;
    form.querySelector('#evidence-feedback').hidden = true;
    return;
  }
  if (event.target.id !== 'large-type') return;
  largeType = event.target.checked;
  document.documentElement.classList.toggle('large-type', largeType);
  try {
    localStorage.setItem('hollow-lantern.large-type', String(largeType));
  } catch {
    announcer.textContent = 'Text size changed for this session.';
  }
});

overlay.addEventListener('submit', async event => {
  if (event.target.id !== 'evidence-form') return;
  event.preventDefault();
  const previous = state;
  await dispatch({ type: 'connect', evidence: new FormData(event.target).getAll('evidence') });
  if (state === previous) {
    const feedback = event.target.querySelector('#evidence-feedback');
    feedback.textContent = 'These clues don’t form a clear connection yet.';
    feedback.hidden = false;
  } else {
    dialogBody.querySelector('.evidence-result')?.focus();
  }
});

document.addEventListener('keydown', event => {
  if (resolvingBattle || overlay.open || event.repeat || event.altKey || event.ctrlKey || event.metaKey || !/^[1-9]$/.test(event.key)) return;
  const index = Number(event.key) - 1;
  const buttons = story.querySelectorAll(state.scene === 'combat' ? '[data-move]' : '[data-choice]');
  if (buttons[index] && !buttons[index].disabled) {
    event.preventDefault();
    buttons[index].click();
  }
});

if (previewRequested && !playtest) {
  document.querySelector('.game-grid').innerHTML =
    '<section class="panel"><h1>Playtest unavailable</h1><p>Open Game Master and start a playtest from a scene.</p><a class="gm-link" href="./gm.html?unlock=1">Game Master</a></section>';
} else {
  draw();
}

if (playtest) {
  window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload();
  });
}
