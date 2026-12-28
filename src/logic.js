// What the card decides, without drawing or touching the page. Tested in Node.
export const MAX_RECTS = 32, MAX_LIGHTS = 24;
const list = x => (Array.isArray(x) ? x.filter(i => i && typeof i === 'object') : []);
const nums = (l, n) => Array.isArray(l) && l.length === n && l.every(Number.isFinite);
const COLOR = /^#[0-9a-f]{6}$/i;
const color = (c, other) => (COLOR.test(c) ? c : other);
export const rects = room => (Array.isArray(room.area?.[0]) ? room.area : [room.area]);

// Clean the description: whatever cannot be drawn is left out. Throws only if nothing can be drawn.
export function readHome(raw) {
  const rooms = list(raw?.rooms).filter(r => typeof r.id === 'string' && rects(r).length && rects(r).every(a => nums(a, 4) && a[2] > 0 && a[3] > 0)).slice(0, 24);
  if (!rooms.length || rooms.flatMap(rects).length > MAX_RECTS) throw new Error(`The home needs 1 to ${MAX_RECTS} rectangles of rooms`);
  const ids = new Set(rooms.map(r => r.id)), seen = new Set();
  const point = q => typeof q.id === 'string' && /^[a-z0-9-]{1,40}$/.test(q.id) && nums(q.at, 3) && [q.room].flat().every(r => ids.has(r)) && !seen.has(q.id) && seen.add(q.id);
  const lights = list(raw.lights).filter(point).map(q => ({ ...q, name: String(q.name ?? q.id), rooms: [q.room].flat(), end: nums(q.end, 3) ? q.end : q.at, color: color(q.color, '#ffbe73') }));
  // Rooms that share a light are open to each other: what glows in one is seen in the other.
  const open = room => [...new Set([room, ...lights.filter(l => l.rooms.includes(room)).flatMap(l => l.rooms)])];
  return {
    view: { turn: 45, tilt: 48, zoom: 1, ...raw.view },
    cut: Number.isFinite(raw.cut) ? raw.cut : 1.4,
    clean: raw.scan?.clean === true,
    rooms: rooms.map(r => ({ ...r, name: String(r.name ?? r.id), dark: r.window === false, floor: color(r.floor, '#b7a58c') })),
    walls: list(raw.walls).filter(w => nums(w.from, 2) && nums(w.to, 2)).map(w => ({ ...w, color: color(w.color, '#c9c5bd') })),
    furniture: list(raw.furniture).filter(f => nums(f.area, 4) && f.area[2] > 0 && f.area[3] > 0 && f.height > 0).map(f => ({ ...f, color: color(f.color, '#b9a78e') })),
    lights,
    devices: list(raw.devices).filter(point).map(q => ({ ...q, name: String(q.name ?? q.id), rooms: open(q.room), end: nums(q.end, 3) ? q.end : q.at, strength: q.strength ?? 0.35, glow: color(q.glow, q.figure ? '#73d9ff' : null) })),
  };
}

// Only a light of the home changes with a tap. Everything else (locks, garage doors, alarms, appliances) opens its window.
const SWITCHES = new Set(['light', 'switch', 'input_boolean']);
export const domain = entity => String(entity ?? '').split('.')[0];
export const tapAction = (isLight, entity) => (isLight && SWITCHES.has(domain(entity)) ? 'toggle' : 'more-info');

const OFF = new Set(['unavailable', 'unknown', 'off', 'power_off', 'normal', 'ok', 'idle', 'standby', 'closed', 'locked', 'docked', 'paused', 'disarmed', 'not_home', 'none', '']);
export function isActive(state) {
  if (!state || OFF.has(state.state.toLowerCase())) return false;
  if (domain(state.entity_id) === 'climate') return !['idle', 'off'].includes(state.attributes.hvac_action);
  if (domain(state.entity_id) === 'sensor') {
    // Power says that an appliance is working; the other numbers do not.
    const watts = Number(state.state) * ({ W: 1, kW: 1000 }[state.attributes.unit_of_measurement] ?? NaN);
    return Number.isFinite(watts) ? watts > 5 : Number.isNaN(Number(state.state));
  }
  return true;
}

// Which points are drawn when they do not all fit, like the names on a map: the lowest rank first.
// A quiet one (a closed door, nobody in a room) needs free space around it.
export const RANK = { on: 0, light: 1, value: 2, quiet: 3 };
export function fitting(points) {
  const shown = [], fits = points.map(() => false);
  for (const i of points.map((_, i) => i).sort((a, b) => points[a].rank - points[b].rank)) {
    const p = points[i], gap = p.rank === RANK.quiet ? 16 : 10; // 10: the 44 px touch area of one never covers the icon of another
    fits[i] = shown.every(q => Math.abs(p.x - q.x) >= (p.width + q.width) / 2 + gap || Math.abs(p.y - q.y) >= (p.height + q.height) / 2 + gap);
    if (fits[i]) shown.push(p);
  }
  return fits;
}

// Color and strength of a light that is on, or null.
export function lightOn(state, light) {
  if (state?.state !== 'on') return null;
  const { rgb_color: rgb, brightness } = state.attributes;
  const level = Number.isFinite(brightness) ? 0.25 + (0.75 * brightness) / 255 : 1;
  return { color: nums(rgb, 3) ? rgb.map(v => v / 255) : [1, 3, 5].map(i => parseInt(light.color.slice(i, i + 2), 16) / 255), strength: level * (light.strength ?? 1) };
}

// Daylight from 0 to 1. A light sensor wins over the sun.
export function daylight(sun, sensor) {
  const lux = sensor && !['unavailable', 'unknown', ''].includes(sensor.state) ? Number(sensor.state) : NaN, clamp = v => Math.min(1, Math.max(0, v));
  if (Number.isFinite(lux)) return clamp(Math.log10(Math.max(1, lux)) / 4);
  const elevation = sun?.attributes.elevation;
  return Number.isFinite(elevation) ? clamp((elevation + 6) / 18) : sun?.state === 'below_horizon' ? 0 : 1;
}

// Is this an outer wall between the home and whoever looks from that side? Then it is lowered to see inside.
export function isInFront({ from: [x, y], to: [X, Y] }, rooms, angle) {
  const l = Math.hypot(X - x, Y - y) || 1, n = [(Y - y) / l, (x - X) / l];
  const inside = side => [0.1, 0.3, 0.5, 0.7, 0.9].some(k => {
    const u = x + (X - x) * k + n[0] * side * 0.25, v = y + (Y - y) * k + n[1] * side * 0.25;
    return rooms.some(r => rects(r).some(([a, b, w, d]) => u > a && u < a + w && v > b && v < b + d));
  });
  const a = inside(1), b = inside(-1);
  return a !== b && (a ? -1 : 1) * (n[0] * Math.sin(angle) + n[1] * Math.cos(angle)) > 0.05;
}

// The form of the visual editor: one entity for each light and device of the home.
export function schema(home, es) {
  const t = (en, sp) => (es ? sp : en);
  const group = (title, points, selector) => ({ type: 'expandable', name: 'entities', title, expanded: true, schema: points.map(p => ({ name: p.id, selector })) });
  const names = Object.fromEntries([...home.lights, ...home.devices].map(p => [p.id, p.name]));
  return {
    schema: [
      { name: 'title', selector: { text: {} } },
      { name: 'height', selector: { number: { min: 200, max: 1200, step: 10, unit_of_measurement: 'px', mode: 'box' } } },
      { name: 'names', selector: { boolean: {} } },
      ...(home.lights.length ? [group(t('Lights: a tap turns them on or off', 'Luces: un toque las enciende o apaga'), home.lights, { entity: { domain: [...SWITCHES] } })] : []),
      ...(home.devices.length ? [group(t('Devices and sensors: a tap opens them', 'Equipos y sensores: un toque los abre'), home.devices, { entity: {} })] : []),
    ],
    computeLabel: s => names[s.name] ?? { title: t('Title', 'Título'), height: t('Height', 'Alto'), names: t('Show the names', 'Mostrar los nombres') }[s.name] ?? s.title ?? s.name,
  };
}
