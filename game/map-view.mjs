const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = value => value.replace(/[&<>"']/g, character => entities[character]);

// Coordinates in the draft use percentages on both axes.
const point = ({ x, y }) => [x, y * .7];
const river = 'M-6 72C14 51 20 49 33 50S55 61 72 49s18-13 34-10';
const town = `
  <g class="atlas-contours">
    <path d="M-8 16C10 5 13 18 31 13S48-4 66 4 83 13 109-4"/>
    <path d="M-8 22C12 11 13 23 33 18S51 2 67 10 86 18 109 4"/>
    <path d="M-8 30C13 15 16 30 35 24S54 9 68 16 86 24 109 10"/>
    <path d="M-4 78C22 49 28 60 43 65S65 68 81 58s21-12 26-8"/>
    <path d="M0 82C24 56 27 65 43 70S66 75 83 64s19-12 25-9"/>
  </g>
  <path class="atlas-water-bank" d="${river}"/>
  <path class="atlas-water" d="${river}"/>
  <path class="atlas-water-line" d="${river}"/>
  <path class="atlas-wall" d="M11 46 18 39 19 26 30 17 54 17 64 13 86 16 92 28 83 40 69 44 59 40 39 44 30 49"/>
  <path class="atlas-bridge" d="M13 59 25 44"/>
  <path class="atlas-bridge-deck" d="M13 59 25 44"/>
  <g class="atlas-roofs">
    <path d="m25 28 5-4 6 2-1 4z m5 7 3-3 3 1-1 4z m8-10 3-4 4 1-1 4z m9-1 4-4 4 2-1 4z m2 11 5-4 5 2-1 3z m6 7 4-4 4 1-1 4z m9-15 4-2 3 2-2 3z m8 7 3-4 5 1-1 5z m8-13 4-2 3 3-4 4z m-61 8 4-2 3 3-3 3z"/>
  </g>
  <g class="atlas-compass" transform="translate(90 57)">
    <circle r="4.2"/><path d="M0-3.5 1.1 1 0 .3-1.1 1z"/><text y="-5.7">N</text>
  </g>`;

export function mapDrawing(map, areaId, exploration) {
  const area = map.areas[areaId];
  const locations = Object.entries(map.locations).filter(([id, location]) =>
    location.area === areaId && (!exploration || exploration.visible.has(id)));
  const shown = new Map(locations);
  const routes = Object.values(map.routes).filter(route =>
    shown.has(route.from) && shown.has(route.to) && (!exploration || exploration.knows(route.requires)));
  const rooms = area.style === 'dungeon' ? locations.map(([, location]) => {
    const [x, y] = point(location);
    return `<rect class="atlas-room" x="${x - 9}" y="${y - 5}" width="18" height="10" rx="1.1"/>`;
  }).join('') : '';
  return `<div class="atlas-drawing atlas-${area.style}" aria-hidden="true">
    <svg viewBox="0 0 100 70" preserveAspectRatio="none">
      ${area.style === 'town' ? town : ''}
      ${routes.map(route => {
        const [x1, y1] = point(shown.get(route.from));
        const [x2, y2] = point(shown.get(route.to));
        const path = area.style === 'dungeon'
          ? `M${x1} ${y1}H${(x1 + x2) / 2}V${y2}H${x2}`
          : `M${x1} ${y1}Q${x1 + (x2 - x1) * .32} ${y1 + (y2 - y1) * .78} ${x2} ${y2}`;
        return `<path class="atlas-route${route.requires ? ' secret' : ''}" d="${path}"/>`;
      }).join('')}
      ${rooms}
    </svg>
    ${locations.map(([id, location]) => {
      const status = id === exploration?.current ? 'current' : !exploration || exploration.visited.has(id) ? 'visited' : 'known';
      const edge = location.x < 15 ? ' at-left' : location.x > 85 ? ' at-right' : '';
      return `<span class="atlas-marker ${status}${edge}${location.y > 85 ? ' at-bottom' : ''}" style="--x:${location.x}%;--y:${location.y}%"><i></i>
        <span class="atlas-label">${escape(location.name)}</span></span>`;
    }).join('')}
  </div>`;
}

export function renderPlayerMap(map, exploration, areaId) {
  if (!areaId) return '<p>Your atlas will fill in as you reach mapped locations.</p>';
  const locationList = Object.entries(map.locations).filter(([id, location]) =>
    location.area === areaId && exploration.visible.has(id));
  return `<div class="atlas-areas" role="group" aria-label="Map area">
    ${exploration.areas.map(id => `<button type="button" data-map-area="${id}" aria-pressed="${id === areaId}">${escape(map.areas[id].name)}</button>`).join('')}
  </div>
  ${mapDrawing(map, areaId, exploration)}
  <ul class="atlas-locations" aria-label="Discovered map locations">
    ${locationList.map(([id, location]) => {
      const status = id === exploration.current ? 'You are here' : exploration.visited.has(id) ? 'Explored' : 'Known';
      return `<li><strong>${escape(location.name)}</strong><span>${status}</span>${location.note ? `<p>${escape(location.note)}</p>` : ''}</li>`;
    }).join('')}
  </ul>`;
}
