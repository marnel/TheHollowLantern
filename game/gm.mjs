import { canEndScene, checkDraft, clueLabels, createDraft, decodeDraft, decodeLiveStory, draftKey, encounters, moods, previewKey, readLiveStory, storyModule } from './draft.mjs';
import { storyEffects } from './engine.mjs';
import { mapStyles } from './atlas.mjs';
import { mapDrawing } from './map-view.mjs';

const $ = selector => document.querySelector(selector);
const escape = value => String(value).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);
const fixedScenes = new Set(['gate', 'combat', 'bell', 'fallen']);
const status = $('#draft-status');
const editor = $('#composition');
const sceneList = $('#scene-list');
const clueList = $('#clue-list');
const previewDialog = $('#playtest-dialog');
const publishDialog = $('#publish-dialog');

window.addEventListener('pageshow', event => {
  if (event.persisted) location.reload();
});
$('#gm-sign-out').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button');
  if (button.disabled) return;
  button.disabled = true;
  notify('');

  try {
    const response = await fetch(form.action, {
      method: 'POST',
      headers: { 'X-Hollow-Lantern-Request': 'sign-out' },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
    if (response.status !== 204 || response.headers.get('X-Hollow-Lantern-Signed-Out') !== 'yes') {
      throw new Error('Sign-out was not confirmed');
    }
  } catch {
    button.disabled = false;
    notify('The server could not confirm sign-out. Try again.');
    return;
  }

  try {
    sessionStorage.removeItem(previewKey);
  } catch {
    // The server has already ended the sign-in session.
  }
  location.replace('./index.html');
});

let liveStory = await readLiveStory().catch(() => null);
renderLiveStatus();
let draft = liveStory ? { ...liveStory.draft, baseRevision: liveStory.revision } : createDraft();
let savedDraft = null;
try {
  savedDraft = localStorage.getItem(draftKey);
  if (savedDraft) draft = decodeDraft(savedDraft);
  setStatus(savedDraft ? 'Draft saved here' : 'Browser draft', true);
} catch {
  setStatus('Draft could not load', false);
  notify('The editor opened a fresh copy. Import a draft file to restore earlier work.');
}
const requestedScene = new URLSearchParams(location.search).get('scene');
let selected = requestedScene && Object.hasOwn(draft.scenes, requestedScene) ? requestedScene : 'gate';

function setStatus(text, ready) {
  if (status.textContent !== text) status.textContent = text;
  status.classList.toggle('ready', ready);
}

function notify(text) {
  const message = $('#workshop-message');
  message.hidden = !text;
  message.textContent = text;
  if (text) message.scrollIntoView({ block: 'nearest' });
}

function renderLiveStatus() {
  const label = $('#live-status');
  if (!liveStory) {
    label.textContent = 'Live story status unavailable';
  } else if (!liveStory.revision) {
    label.textContent = 'Live story · Original chapter';
  } else {
    const time = new Date(liveStory.publishedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    label.textContent = `Live story · Published ${time}`;
  }
}

function saveDraft(replace = false) {
  try {
    if (!replace && localStorage.getItem(draftKey) !== savedDraft) {
      setStatus('Draft changed in another tab', false);
      return false;
    }
    const snapshot = JSON.stringify(draft);
    localStorage.setItem(draftKey, snapshot);
    savedDraft = snapshot;
    setStatus('Draft saved here', true);
    return true;
  } catch {
    setStatus('Draft save unavailable', false);
    return false;
  }
}

function options(values, current, emptyLabel) {
  const entries = Object.entries(values);
  if (emptyLabel) entries.unshift(['', emptyLabel]);
  if (current && !Object.hasOwn(values, current)) entries.unshift([current, `Unavailable · ${current}`]);
  return entries.map(([value, label]) =>
    `<option value="${escape(value)}"${value === current ? ' selected' : ''}>${escape(label)}</option>`).join('');
}

function selectScene(id, focus = true) {
  if (!Object.hasOwn(draft.scenes, id)) return;
  selected = id;
  const url = new URL(location.href);
  url.searchParams.set('scene', id);
  history.replaceState(null, '', url);
  renderScenes();
  renderEditor();
  if (focus) $('#editor-title').focus();
}

function renderScenes() {
  const filter = $('#scene-search').value.trim().toLowerCase();
  const list = Object.entries(draft.scenes).filter(([id, scene]) =>
    `${id} ${scene.title} ${scene.place}`.toLowerCase().includes(filter));
  sceneList.innerHTML = list.length ? list.map(([id, scene]) =>
    `<button type="button" class="scene-option" data-scene="${id}"${selected === id ? ' aria-current="true"' : ''}>
      <strong>${escape(scene.title.trim() || 'Untitled scene')}</strong>
      <span>${id === 'gate' ? 'Opening scene' : scene.end ? 'Ending' : escape(scene.place.trim() || id)}</span>
    </button>`).join('') : '<p>No scenes match your search.</p>';
}

function renderEditor() {
  const scene = draft.scenes[selected];
  const destinations = Object.fromEntries(Object.entries(draft.scenes)
    .filter(([id]) => id !== 'combat').map(([id, item]) => [id, `${item.title.trim() || 'Untitled scene'} · ${id}`]));
  const customClues = Object.fromEntries(Object.entries(draft.clues).map(([id, clue]) => [id, clue.name.trim() || id]));
  const flags = clueLabels(draft);
  editor.innerHTML = `<div class="section-line editor-heading">
    <div><div class="eyebrow">SCENE EDITOR</div><h2 id="editor-title" tabindex="-1">${escape(scene.title.trim() || 'Untitled scene')}</h2><code>${selected}</code></div>
    <button type="button" class="primary" id="playtest">Playtest scene</button>
  </div>
  <div class="editor-fields">
    <label>Scene title <input id="scene-title-field" data-field="title" value="${escape(scene.title)}"></label>
    <label>Location <input data-field="place" value="${escape(scene.place)}"></label>
    <label>Map location <select data-scene-location>${options(mapLocationNames(), draft.map.scenes[selected] ?? '', 'Unmapped')}</select></label>
    <label>Illustration mood <select data-field="mood">${options(moods, scene.mood)}</select></label>
    <label>Encounter <select data-field="encounter"${selected === 'combat' ? ' disabled' : ''}>${options(
      selected === 'combat' ? { combat: encounters.combat } : { shop: encounters.shop, dice: encounters.dice },
      scene.encounter ?? '', selected === 'combat' ? '' : 'None')}</select></label>
    ${selected === 'combat' ? `<label>Victory destination <select data-field="victoryTo">${options(destinations, scene.victoryTo ?? '', 'Bell, default')}</select></label>` : ''}
    <div class="editor-wide">
      <label class="check-field"><input type="checkbox" data-field="end" aria-describedby="ending-hint"> This scene ends the chapter</label>
      <p class="field-hint" id="ending-hint" hidden></p>
    </div>
    <label class="editor-wide">Story text <span class="field-hint">Use a blank line between paragraphs.</span>
      <textarea data-field="paragraphs" rows="9">\n${escape(scene.paragraphs.join('\n\n'))}</textarea>
    </label>
  </div>
  <div class="choice-editor">
    <div class="section-line"><h3>Choices</h3><button type="button" class="gm-secondary" id="add-choice"${scene.end || selected === 'combat' ? ' disabled' : ''}>Add choice</button></div>
    ${(scene.choices ?? []).map((choice, index, list) => `<fieldset class="choice-editor-card" data-choice-index="${index}">
      <legend>Choice ${index + 1}</legend>
      <div class="editor-fields">
        <label>Choice text <input data-choice-field="label" value="${escape(choice.label)}"></label>
        <label>Supporting line <input data-choice-field="detail" value="${escape(choice.detail ?? '')}"></label>
        <label>Destination <select data-choice-field="to"${choice.action === 'beginFight' ? ' disabled' : ''}>${options(destinations, choice.to ?? '', choice.action === 'beginFight' ? 'Combat, set by effect' : 'Choose a scene')}</select></label>
        <label>Game effect <select data-choice-field="action">${options(storyEffects, choice.action ?? '', 'None')}</select></label>
        <label>Requires clue <select data-choice-field="requires">${options(flags, choice.requires ?? '', 'None')}</select></label>
        <label>Grants clue <select data-choice-field="grant">${options(customClues, choice.grant ?? '', 'None')}</select></label>
      </div>
      <div class="choice-tools">
        <button type="button" class="gm-secondary" data-move="-1"${index === 0 ? ' disabled' : ''}>Move up</button>
        <button type="button" class="gm-secondary" data-move="1"${index === list.length - 1 ? ' disabled' : ''}>Move down</button>
        <button type="button" class="gm-secondary danger" data-remove-choice>Remove choice</button>
      </div>
    </fieldset>`).join('')}
    <p id="ending-info" hidden>Readers finish the chapter here.</p>
    ${selected === 'combat' ? '<p>Defeat leads to the keeper’s mercy.</p>' : ''}
  </div>
  ${fixedScenes.has(selected) ? '' : '<button type="button" class="gm-secondary danger" id="delete-scene">Delete scene</button>'}`;
  updateEndingControls(scene);
}

function updateEndingControls(scene) {
  const canEnd = canEndScene(scene);
  const ending = editor.querySelector('[data-field="end"]');
  ending.checked = Boolean(scene.end);
  ending.disabled = !scene.end && !canEnd;
  const hint = $('#ending-hint');
  hint.hidden = canEnd;
  hint.textContent = scene.end
    ? 'Clear the ending checkbox to keep this scene’s choices and encounter.'
    : 'To make this scene an ending, first remove its choices and clear its encounter.';
  $('#ending-info').hidden = !scene.end || !canEnd;
  editor.querySelector('[data-field="encounter"]').disabled = selected === 'combat' || (scene.end && canEnd);
  $('#add-choice').disabled = Boolean(scene.end) || selected === 'combat';
}

function renderClues() {
  clueList.innerHTML = Object.entries(draft.clues).map(([id, clue]) => {
    const otherClues = Object.fromEntries(Object.entries(draft.clues)
      .filter(([candidate]) => candidate !== id).map(([candidate, entry]) => [candidate, entry.name.trim() || candidate]));
    return `<fieldset class="choice-editor-card" data-clue="${id}">
    <legend>${id}</legend><div class="editor-fields">
      <label>Clue name <input data-clue-field="name" value="${escape(clue.name)}"></label>
      <label>Journal entry <textarea data-clue-field="journal" rows="2">\n${escape(clue.journal ?? '')}</textarea></label>
      <label>First evidence clue <select data-clue-source="0">${options(otherClues, clue.sources?.[0] ?? '', 'None')}</select></label>
      <label>Second evidence clue <select data-clue-source="1">${options(otherClues, clue.sources?.[1] ?? '', 'None')}</select></label>
    </div><button type="button" class="gm-secondary danger" data-remove-clue>Remove clue</button>
  </fieldset>`;
  }).join('');
}

function mapLocationNames() {
  return Object.fromEntries(Object.entries(draft.map.locations).map(([id, location]) =>
    [id, `${location.name || id} · ${draft.map.areas[location.area]?.name || location.area}`]));
}

function renderMapPreview() {
  const area = $('#map-preview-area').value;
  $('#map-preview').innerHTML = Object.hasOwn(draft.map.areas, area) ? mapDrawing(draft.map, area) : '';
}

function syncMapLabels() {
  const locations = mapLocationNames();
  const areas = Object.fromEntries(Object.entries(draft.map.areas).map(([id, area]) => [id, area.name.trim() || id]));
  for (const select of document.querySelectorAll('[data-scene-location], [data-map-field="from"], [data-map-field="to"]')) {
    select.innerHTML = options(locations, select.value,
      select.hasAttribute('data-scene-location') ? 'Unmapped' : 'Choose a location');
  }
  for (const select of document.querySelectorAll('#map-preview-area, [data-map-field="area"]')) {
    select.innerHTML = options(areas, select.value);
  }
}

function renderMapEditor() {
  const { areas, locations, routes } = draft.map;
  const areaNames = Object.fromEntries(Object.entries(areas).map(([id, area]) => [id, area.name.trim() || id]));
  const places = mapLocationNames();
  const flags = clueLabels(draft);
  const preview = $('#map-preview-area');
  preview.innerHTML = options(areaNames, preview.value);
  renderMapPreview();
  const select = (label, key, values, value, empty) =>
    `<label>${label}<select data-map-field="${key}">${options(values, value ?? '', empty)}</select></label>`;
  const text = (label, key, value) => `<label>${label}<input data-map-field="${key}" value="${escape(value ?? '')}"></label>`;
  const number = (label, key, value) =>
    `<label>${label}<input type="number" min="0" max="100" step="any" data-map-field="${key}" value="${value}"></label>`;
  const card = (group, id, label, fields, inUse = false) => `<fieldset class="choice-editor-card" data-map-group="${group}" data-map-id="${id}">
    <legend>${label} · ${id}</legend><div class="editor-fields">${fields}</div>
    <div class="choice-tools"><button type="button" class="gm-secondary danger" data-remove-map ${inUse ? 'disabled' : ''}>Remove ${label.toLowerCase()}</button></div>
    ${group === 'areas' ? `<p class="map-area-hint"${inUse ? '' : ' hidden'}>Move or remove the locations in this area to remove it.</p>` : ''}</fieldset>`;
  $('#map-editor').innerHTML = [
    ...Object.entries(areas).map(([id, area]) => card('areas', id, 'Area',
      text('Area name', 'name', area.name) + select('Map style', 'style', mapStyles, area.style),
      Object.values(locations).some(location => location.area === id))),
    ...Object.entries(locations).map(([id, location]) => card('locations', id, 'Location',
      text('Map label', 'name', location.name) + select('Area', 'area', areaNames, location.area)
      + number('Across from left (%)', 'x', location.x) + number('Down from top (%)', 'y', location.y)
      + select('Reveal with clue', 'requires', flags, location.requires, 'When approached')
      + text('Map note', 'note', location.note))),
    ...Object.entries(routes).map(([id, route]) => card('routes', id, 'Route',
      select('From', 'from', places, route.from, 'Choose a location')
      + select('To', 'to', places, route.to, 'Choose a location')
      + select('Reveal route with clue', 'requires', flags, route.requires, 'No clue required'))),
  ].join('');
  $('[data-add-map="locations"]').disabled = !Object.keys(areas).length;
  $('[data-add-map="routes"]').disabled = Object.keys(locations).length < 2;
}

function renderIssues(issues = checkDraft(draft)) {
  const errors = issues.filter(issue => issue.level === 'error').length;
  const warnings = issues.length - errors;
  $('#issue-count').textContent = issues.length ? `${errors} errors · ${warnings} warnings` : 'No issues';
  $('#issues').innerHTML = issues.length ? `<ul>${issues.map(({ scene, message, level, code }) => {
    const label = scene ? draft.scenes[scene].title.trim() || scene : '';
    return `<li><strong class="${level}">${level === 'error' ? 'Error' : 'Warning'}</strong>
      ${scene ? `<button type="button" class="text-button issue-scene" data-scene="${scene}">${escape(label)}</button>` : ''}
      <span>${escape(message)}</span>
      ${code === 'ending-conflict' ? `<button type="button" class="gm-secondary" data-clear-ending="${scene}">Keep scene open</button>` : ''}</li>`;
  }).join('')}</ul>` : '<p>All scene links are valid and every scene has a link path from the opening.</p>';
}

function validate() {
  const issues = checkDraft(draft);
  if (!issues.some(issue => issue.level === 'error')) return true;
  renderIssues(issues);
  $('#story-check').open = true;
  $('#story-check').querySelector('summary').focus();
  return false;
}

function newId(collection, base) {
  let suffix = 1;
  while (Object.hasOwn(collection, `${base}-${suffix}`)) suffix += 1;
  return `${base}-${suffix}`;
}

function refresh(replace = false) {
  const saved = saveDraft(replace);
  renderScenes();
  renderClues();
  renderMapEditor();
  renderIssues();
  return saved;
}

function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$('#scene-search').addEventListener('input', renderScenes);
$('#map-preview-area').addEventListener('change', renderMapPreview);
document.addEventListener('input', event => {
  const target = event.target;
  const { field, choiceField, clueField, clueSource, mapField } = target.dataset;
  const scene = draft.scenes[selected];
  if (mapField) {
    const { mapGroup, mapId } = target.closest('[data-map-group]').dataset;
    const value = target.type === 'number' ? target.valueAsNumber : target.value;
    if (target.type === 'number' && (!Number.isFinite(value) || value < 0 || value > 100)) return;
    draft.map[mapGroup][mapId][mapField] = value;
    renderMapPreview();
  } else if (target.hasAttribute('data-scene-location')) {
    if (target.value) draft.map.scenes[selected] = target.value;
    else delete draft.map.scenes[selected];
  } else if (field) {
    scene[field] = field === 'paragraphs' ? target.value.split(/\r?\n[ \t]*\r?\n/) : field === 'end' ? target.checked : target.value;
    if (field === 'end' || field === 'encounter') updateEndingControls(scene);
    if (['title', 'place', 'end'].includes(field)) {
      const current = sceneList.querySelector('[aria-current]');
      if (current) {
        current.querySelector('strong').textContent = scene.title.trim() || 'Untitled scene';
        current.querySelector('span').textContent = selected === 'gate' ? 'Opening scene' : scene.end ? 'Ending' : scene.place.trim() || selected;
      }
      $('#editor-title').textContent = scene.title.trim() || 'Untitled scene';
    }
  } else if (choiceField) {
    const choice = scene.choices[target.closest('[data-choice-index]').dataset.choiceIndex];
    choice[choiceField] = target.value;
    if (choiceField === 'action' && target.value === 'beginFight') choice.to = '';
  } else if (clueField) {
    draft.clues[target.closest('[data-clue]').dataset.clue][clueField] = target.value;
  } else if (clueSource !== undefined) {
    const clue = draft.clues[target.closest('[data-clue]').dataset.clue];
    (clue.sources ??= ['', ''])[Number(clueSource)] = target.value;
    if (!clue.sources.some(Boolean)) delete clue.sources;
  } else return;
  saveDraft();
  renderIssues();
});

document.addEventListener('change', event => {
  const target = event.target;
  if (target.dataset.mapField) {
    const { mapGroup, mapId } = target.closest('[data-map-group]').dataset;
    const key = target.dataset.mapField;
    if (key === 'name') syncMapLabels();
    if (target.type === 'number') target.value = draft.map[mapGroup][mapId][key];
    if (key === 'area') {
      for (const card of document.querySelectorAll('[data-map-group="areas"]')) {
        const inUse = Object.values(draft.map.locations).some(location => location.area === card.dataset.mapId);
        card.querySelector('[data-remove-map]').disabled = inUse;
        card.querySelector('.map-area-hint').hidden = !inUse;
      }
    }
    return;
  }
  if (target.dataset.clueField === 'name' || target.dataset.choiceField === 'action') {
    const index = target.closest('[data-choice-index]')?.dataset.choiceIndex;
    renderEditor();
    if (target.dataset.clueField) renderMapEditor();
    if (index !== undefined) editor.querySelector(`[data-choice-index="${index}"] [data-choice-field="action"]`).focus();
  }
});

document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const scene = draft.scenes[selected];
  const { scene: sceneId, move, clearEnding } = button.dataset;
  const row = button.closest('[data-choice-index]');
  if (button.dataset.addMap) {
    const group = button.dataset.addMap;
    const label = { areas: 'area', locations: 'location', routes: 'route' }[group];
    const id = newId(draft.map[group], label);
    const defaults = {
      areas: { name: 'New area', style: 'plain' },
      locations: { name: 'New location', area: $('#map-preview-area').value, x: 50, y: 50 },
      routes: { from: '', to: '' },
    };
    draft.map[group][id] = defaults[group];
    renderEditor();
    refresh();
    const card = document.querySelector(`[data-map-group="${group}"][data-map-id="${id}"]`);
    card.querySelector('input, select').focus();
  } else if (button.hasAttribute('data-remove-map')) {
    const { mapGroup, mapId } = button.closest('[data-map-group]').dataset;
    if (mapGroup === 'locations') {
      if (!window.confirm('Remove this location and its routes and scene assignments from the draft?')) return;
      for (const [id, route] of Object.entries(draft.map.routes)) {
        if (route.from === mapId || route.to === mapId) delete draft.map.routes[id];
      }
      for (const [id, location] of Object.entries(draft.map.scenes)) {
        if (location === mapId) delete draft.map.scenes[id];
      }
    }
    delete draft.map[mapGroup][mapId];
    renderEditor();
    refresh();
    document.querySelector(`[data-add-map="${mapGroup}"]`)?.focus();
  } else if (sceneId) selectScene(sceneId);
  else if (clearEnding && Object.hasOwn(draft.scenes, clearEnding)) {
    draft.scenes[clearEnding].end = false;
    if (selected === clearEnding) {
      updateEndingControls(draft.scenes[clearEnding]);
      $('#editor-title').focus();
    } else {
      selectScene(clearEnding);
    }
    refresh();
    notify('Ending cleared. Your story text and choices are still in the draft.');
  }
  else if (button.id === 'add-scene') {
    const id = newId(draft.scenes, 'scene');
    draft.scenes[id] = { title: 'Untitled scene', place: '', mood: 'town', paragraphs: [''], choices: [] };
    $('#scene-search').value = '';
    selectScene(id, false);
    refresh();
    $('#scene-title-field').select();
  } else if (button.id === 'delete-scene') {
    if (fixedScenes.has(selected) || !window.confirm(`Delete “${scene.title}” from this draft? Links to it will need a new destination.`)) return;
    delete draft.scenes[selected];
    delete draft.map.scenes[selected];
    selectScene('gate');
    refresh();
  } else if (button.id === 'add-choice') {
    (scene.choices ??= []).push({ label: '', glyph: '◇' });
    renderEditor();
    refresh();
    editor.querySelector(`[data-choice-index="${scene.choices.length - 1}"] input`).focus();
  } else if (row && (move || button.hasAttribute('data-remove-choice'))) {
    const index = Number(row.dataset.choiceIndex);
    const [choice] = scene.choices.splice(index, 1);
    if (move) scene.choices.splice(index + Number(move), 0, choice);
    renderEditor();
    refresh();
    const next = move ? index + Number(move) : Math.min(index, scene.choices.length - 1);
    (editor.querySelector(`[data-choice-index="${next}"] input`) ?? $('#add-choice')).focus();
  } else if (button.id === 'add-clue') {
    const id = newId(draft.clues, 'clue');
    draft.clues[id] = { name: '', journal: '' };
    renderEditor();
    refresh();
    clueList.querySelector(`[data-clue="${id}"] input`).focus();
  } else if (button.hasAttribute('data-remove-clue')) {
    const id = button.closest('[data-clue]').dataset.clue;
    if (!window.confirm(`Remove “${draft.clues[id].name || id}” from this draft? Choices that use it will need updating.`)) return;
    delete draft.clues[id];
    renderEditor();
    refresh();
    $('#add-clue').focus();
  } else if (button.id === 'import-button') $('#import-file').click();
  else if (button.id === 'export-draft') download('hollow-lantern-draft.json', JSON.stringify(draft, null, 2), 'application/json');
  else if (button.id === 'export-story' && validate()) {
    download('story.mjs', storyModule(draft), 'text/javascript');
    notify('Replace game/story.mjs with the downloaded file to make this the playable chapter.');
  } else if (button.id === 'playtest' && validate()) showPlaytest();
  else if (button.id === 'publish-story' && validate()) {
    const message = $('#publish-message');
    message.hidden = true;
    publishDialog.showModal();
  }
});

$('#load-live').addEventListener('click', async event => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    liveStory = await readLiveStory();
    renderLiveStatus();
    if (!window.confirm('Replace this browser draft with the live story? Export the draft first if you want a backup.')) return;
    draft = { ...liveStory.draft, baseRevision: liveStory.revision };
    $('#scene-search').value = '';
    selectScene('gate');
    refresh(true);
    notify('Loaded the live story into the editor.');
  } catch {
    notify('The live story could not be loaded. Your browser draft is still open.');
  } finally {
    button.disabled = false;
  }
});

$('#publish-form').addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.currentTarget.querySelector('button');
  const message = $('#publish-message');
  if (button.disabled) return;
  button.disabled = true;
  message.hidden = false;
  message.textContent = 'Publishing…';
  try {
    const response = await fetch('./gm-publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expectedRevision: draft.baseRevision ?? null, draft }),
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
    });
    if (response.status === 401) throw new Error('Your Game Master session expired. Sign in again to publish.');
    const result = await response.text();
    if (!response.ok) throw new Error(JSON.parse(result)?.error || 'The server could not publish this draft.');
    liveStory = decodeLiveStory(result);
    draft.baseRevision = liveStory.revision;
    saveDraft();
    renderLiveStatus();
    publishDialog.close();
    notify('Story published. Players will see it when they open or reload the game.');
  } catch (error) {
    message.textContent = error instanceof SyntaxError || error instanceof TypeError || error.name === 'TimeoutError'
      ? 'Could not confirm publication. Check the live story before trying again.'
      : error.message;
  } finally {
    button.disabled = false;
  }
});

$('#import-file').addEventListener('change', async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  try {
    const imported = decodeDraft(await file.text());
    if (!window.confirm('Replace the current browser draft with the imported file?')) return;
    liveStory = await readLiveStory().catch(() => null);
    if (liveStory) imported.baseRevision = liveStory.revision;
    renderLiveStatus();
    draft = imported;
    $('#scene-search').value = '';
    selectScene('gate');
    notify(refresh(true) ? 'Draft imported.' : 'Draft opened for this session. Export it to keep a copy.');
  } catch {
    notify('This file could not be read as a Hollow Lantern draft. Choose a JSON file exported from Game Master.');
  }
});

function showPlaytest() {
  const flags = Object.entries(clueLabels(draft));
  $('#playtest-options').innerHTML = `<p>Start at <strong>${escape(draft.scenes[selected].title)}</strong> with fresh player stats.</p>
    <form id="preview-form">
      ${flags.length ? `<fieldset><legend>Start with clues</legend>${flags.map(([id, name]) =>
        `<label class="check-field"><input type="checkbox" name="flags" value="${id}"> ${escape(name)}</label>`).join('')}</fieldset>` : ''}
      <p id="preview-error" role="status" hidden></p><button class="primary" type="submit">Start playtest</button>
    </form>`;
  previewDialog.showModal();
}

previewDialog.addEventListener('submit', event => {
  if (event.target.id !== 'preview-form') return;
  event.preventDefault();
  const flags = new FormData(event.target).getAll('flags');
  try {
    if (!saveDraft()) throw new Error('Could not save the current draft');
    sessionStorage.setItem(previewKey, JSON.stringify({ draft, start: selected, flags }));
    location.href = './gm-playtest?playtest';
  } catch {
    const error = $('#preview-error');
    error.hidden = false;
    error.textContent = 'The editor could not save this playtest. Close this dialog and export your draft to keep a copy.';
  }
});

renderScenes();
renderEditor();
renderClues();
renderMapEditor();
renderIssues();
