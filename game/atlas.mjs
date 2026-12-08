export const mapStyles = { town: 'River town', dungeon: 'Dungeon floor', plain: 'Unillustrated' };

const openingMap = {
  areas: {
    hollow: { name: 'Vesper Hollow', style: 'town' },
    tower: { name: 'Bell Tower', style: 'dungeon' },
  },
  locations: {
    gate: { name: 'Town Gate', area: 'hollow', x: 24, y: 64 },
    row: { name: 'Lantern Row', area: 'hollow', x: 43, y: 45 },
    river: { name: 'River Steps', area: 'hollow', x: 47, y: 78 },
    square: { name: 'Bell Square', area: 'hollow', x: 72, y: 29 },
    arch: { name: 'Seventh Arch', area: 'hollow', x: 76, y: 77, requires: 'river', note: 'Six arches above the water. Seven in the reflection.' },
    entry: { name: 'Tower Entry', area: 'tower', x: 20, y: 72 },
    stairs: { name: 'Stairwell', area: 'tower', x: 50, y: 57 },
    chamber: { name: 'Bell Chamber', area: 'tower', x: 76, y: 29 },
  },
  routes: {
    'gate-row': { from: 'gate', to: 'row' },
    'gate-river': { from: 'gate', to: 'river' },
    'row-square': { from: 'row', to: 'square' },
    'river-square': { from: 'river', to: 'square' },
    'river-arch': { from: 'river', to: 'arch', requires: 'river' },
    'entry-stairs': { from: 'entry', to: 'stairs' },
    'stairs-chamber': { from: 'stairs', to: 'chamber' },
  },
  scenes: {
    gate: 'gate', notice: 'gate', market: 'row', shop: 'row', dice: 'row', river: 'river',
    square: 'square', combat: 'square', fallen: 'square', 'tower-entry': 'entry', 'tower-stairs': 'stairs',
    bell: 'chamber', living: 'chamber', lost: 'chamber', silence: 'chamber',
    'lantern-till-echo': 'row', 'lantern-debt-ledger': 'row', 'lantern-debt-story': 'row',
  },
};

// Upgrade drafts without map data once. A deliberate empty map is valid.
export function addOpeningMap(draft) {
  if (draft.map) return draft;
  const scenes = { ...draft.scenes };
  const watch = scenes.square?.choices?.find(choice => choice.action === 'passWatch' && choice.to === 'bell');
  const addTowerScenes = watch && scenes.combat?.encounter === 'combat' && !scenes.combat.victoryTo && Object.hasOwn(scenes, 'bell')
    && !Object.hasOwn(scenes, 'tower-entry') && !Object.hasOwn(scenes, 'tower-stairs');
  if (addTowerScenes) {
    scenes.square = { ...scenes.square, choices: scenes.square.choices.map(choice =>
      choice === watch ? { ...choice, to: 'tower-entry' } : choice) };
    scenes.combat = { ...scenes.combat, victoryTo: 'tower-entry' };
    scenes['tower-entry'] = {
      title: 'Inside the Tower', place: 'Bell Tower', mood: 'tower',
      paragraphs: ['The heavy door settles against its frame. On the inside, somebody has scratched a line into the stone at the height of a child’s shoulder. Then another, a little higher. The last one has no name beside it.'],
      choices: [{ label: 'Follow the stairs', to: 'tower-stairs', glyph: '♜' }],
    };
    scenes['tower-stairs'] = {
      title: 'The Worn Stair', place: 'Bell Tower', mood: 'tower',
      paragraphs: ['The stairs turn tightly enough that the lantern lights your own hand twice, first on the rail, then in the small polished hollow worn by years of hands before yours. From the chamber above comes the quiet sound of a spoon against a cup.'],
      choices: [{ label: 'Climb to the bell chamber', to: 'bell', glyph: '✧' }],
    };
  }
  const map = structuredClone(openingMap);
  for (const id of Object.keys(map.scenes)) {
    if (!Object.hasOwn(scenes, id) || (!addTowerScenes && ['tower-entry', 'tower-stairs'].includes(id))) {
      delete map.scenes[id];
    }
  }
  return { ...draft, scenes, map };
}

export function mapForPlayer(map, state) {
  const locationFor = id => Object.hasOwn(map.scenes, id) && Object.hasOwn(map.locations, map.scenes[id]) ? map.scenes[id] : undefined;
  const current = locationFor(state.scene);
  const visited = new Set([...(state.visitedScenes ?? []), state.scene].map(locationFor).filter(Boolean));
  const knows = clue => !clue || (Object.hasOwn(state.flags, clue) && state.flags[clue]);
  const visible = new Set(visited);
  for (const route of Object.values(map.routes)) {
    if (!knows(route.requires)) continue;
    for (const [from, to] of [[route.from, route.to], [route.to, route.from]]) {
      const neighbor = map.locations[to];
      if (visited.has(from) && neighbor && map.locations[from]?.area === neighbor.area && knows(neighbor.requires)) visible.add(to);
    }
  }
  for (const [id, location] of Object.entries(map.locations)) {
    if (location.requires && knows(location.requires)) visible.add(id);
  }
  const visitedAreas = new Set([...visited].map(id => map.locations[id].area));
  const areas = Object.keys(map.areas).filter(id => visitedAreas.has(id));
  return { current, visited, visible, areas, knows };
}
