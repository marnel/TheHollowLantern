import { storyEffects, storyFlags } from './engine.mjs';
import * as bundledStory from './story.mjs';
import { addLanternPrototype } from './lantern.mjs';

const { chapterVersion = 1, clues, goods, scenes } = bundledStory;
export const draftKey = 'hollow-lantern.draft.v1';
export const previewKey = 'hollow-lantern.preview.v1';
export const liveStoryCacheKey = 'hollow-lantern.live-story.v1';
export const moods = { town: 'Town', river: 'River', tower: 'Tower', dawn: 'Dawn', echo: 'Lantern echo' };
export const encounters = { shop: 'Merchant shop', dice: 'Dice table', combat: 'Bellwarden fight' };
const idPattern = /^[a-z][a-z0-9-]{0,63}$/;

export function isStoryRevision(value) {
  return value === null || (typeof value === 'string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/.test(value));
}

export function createDraft() {
  return addLanternPrototype({ version: chapterVersion, scenes: structuredClone(scenes), clues: structuredClone(clues) });
}

export function decodeDraft(raw) {
  const draft = JSON.parse(raw);
  const object = value => value && typeof value === 'object' && !Array.isArray(value);
  const optionalText = value => value === undefined || typeof value === 'string';
  const choiceKeys = ['label', 'detail', 'glyph', 'to', 'action', 'requires', 'grant'];
  if (![1, 2].includes(draft?.version) || !object(draft.scenes) || !Object.hasOwn(draft.scenes, 'gate') || !object(draft.clues)
    || (draft.baseRevision !== undefined && !isStoryRevision(draft.baseRevision))
    || !Object.entries(draft.scenes).every(([id, scene]) => idPattern.test(id) && object(scene)
      && ['title', 'place', 'mood'].every(key => typeof scene[key] === 'string')
      && optionalText(scene.encounter) && (scene.end === undefined || typeof scene.end === 'boolean')
      && Array.isArray(scene.paragraphs) && scene.paragraphs.every(value => typeof value === 'string')
      && (scene.choices === undefined || (Array.isArray(scene.choices) && scene.choices.every(choice =>
        object(choice) && typeof choice.label === 'string' && choiceKeys.every(key => optionalText(choice[key]))))))
    || !Object.entries(draft.clues).every(([id, clue]) => idPattern.test(id) && !Object.hasOwn(storyFlags, id)
      && object(clue) && typeof clue.name === 'string' && optionalText(clue.journal)
      && (clue.sources === undefined || (Array.isArray(clue.sources) && clue.sources.length === 2
        && clue.sources.every(id => typeof id === 'string' && (id === '' || idPattern.test(id))))))) {
    throw new Error('Choose a valid Hollow Lantern draft JSON file.');
  }
  return addLanternPrototype(draft);
}

export function decodeLiveStory(raw) {
  const story = JSON.parse(raw);
  if (!isStoryRevision(story?.revision) || (story.revision !== null && !Number.isFinite(Date.parse(story.publishedAt)))) {
    throw new Error('Invalid live story');
  }
  return { ...story, draft: decodeDraft(JSON.stringify(story.draft)) };
}

export async function readLiveStory() {
  const response = await fetch('./story.json', { cache: 'no-store', signal: AbortSignal.timeout(4000) });
  if (!response.ok) throw new Error('Live story unavailable');
  return decodeLiveStory(await response.text());
}

export function clueLabels(draft) {
  return {
    ...storyFlags,
    ...Object.fromEntries(Object.entries(draft.clues).map(([id, clue]) => [id, clue.name.trim() || id])),
  };
}

export function canEndScene(scene) {
  return !scene.encounter && !scene.choices?.length;
}

function sceneLinks(scene) {
  if (scene.encounter === 'combat') return ['bell', 'fallen'];
  return (scene.choices ?? []).flatMap(choice => choice.action === 'beginFight' ? ['combat'] : choice.to ? [choice.to] : []);
}

export function checkDraft(draft) {
  const { scenes, clues } = draft;
  const flags = clueLabels(draft);
  const issues = [];
  const report = (message, scene, level = 'error') => issues.push({ message, scene, level });
  const knownScene = id => Object.hasOwn(scenes, id);

  for (const [id, clue] of Object.entries(clues)) {
    if (!clue.name.trim()) report(`Clue “${id}” needs a name.`);
    if (clue.sources && (new Set(clue.sources).size !== 2
      || clue.sources.some(source => source === id || !Object.hasOwn(clues, source)))) {
      report(`Deduction “${clue.name.trim() || id}” needs two different evidence clues.`);
    }
  }
  for (const [id, scene] of Object.entries(scenes)) {
    if (!scene.title.trim() || !scene.place.trim()) report('Enter a scene title and location.', id);
    if (!scene.paragraphs.some(paragraph => paragraph.trim())) report('Write at least one paragraph.', id);
    if (!Object.hasOwn(moods, scene.mood)) report('Choose an illustration mood.', id);
    if (scene.encounter && !Object.hasOwn(encounters, scene.encounter)) report('Choose a supported encounter.', id);
    if ((id === 'combat') !== (scene.encounter === 'combat')) report('Use the existing Combat scene for the bellwarden fight.', id);
    if (scene.end && !canEndScene(scene)) {
      issues.push({
        scene: id, level: 'error', code: 'ending-conflict',
        message: 'This ending still has choices or an encounter. Clear “This scene ends the chapter” to keep them.',
      });
    }
    if (!scene.end && scene.encounter !== 'combat' && !scene.choices?.length) report('Add a choice or mark this scene as an ending.', id);
    if (scene.encounter === 'combat' && scene.choices?.length) report('Combat moves provide the exits for this scene. Remove its story choices.', id);
    if (scene.encounter === 'combat' && (!knownScene('bell') || !knownScene('fallen'))) report('Combat needs both the bell and fallen scenes.', id);
    if (scene.choices?.length && scene.choices.every(choice => choice.requires)) report('Readers without the required clues may get stuck here.', id, 'warning');

    for (const [index, choice] of (scene.choices ?? []).entries()) {
      const prefix = `Choice ${index + 1}`;
      if (!choice.label.trim()) report(`${prefix} needs a label.`, id);
      if (choice.action && !Object.hasOwn(storyEffects, choice.action)) report(`${prefix} uses an unknown effect.`, id);
      if (choice.action === 'beginFight') {
        if (!knownScene('combat') || choice.to) report(`${prefix} needs the Combat scene and uses it as its destination. Clear the destination field.`, id);
      } else if (!choice.to || !knownScene(choice.to) || choice.to === 'combat') {
        report(`${prefix} needs a valid destination. Use the fight effect to enter Combat.`, id);
      }
      if (choice.requires && !Object.hasOwn(flags, choice.requires)) report(`${prefix} requires a missing clue “${choice.requires}”.`, id);
      if (choice.grant && !Object.hasOwn(clues, choice.grant)) report(`${prefix} grants a missing custom clue “${choice.grant}”.`, id);
    }
  }

  const visited = new Set();
  const queue = ['gate'];
  for (const id of queue) {
    if (!knownScene(id) || visited.has(id)) continue;
    visited.add(id);
    queue.push(...sceneLinks(scenes[id]));
  }
  for (const id of Object.keys(scenes)) {
    if (!visited.has(id)) report('This scene has no route from the opening scene.', id, 'warning');
  }
  return issues;
}

export function storyModule(draft) {
  return `export const chapterVersion = ${draft.version};\n\nexport const goods = ${JSON.stringify(goods, null, 2)};\n\nexport const clues = ${JSON.stringify(draft.clues, null, 2)};\n\nexport const scenes = ${JSON.stringify(draft.scenes, null, 2)};\n`;
}
