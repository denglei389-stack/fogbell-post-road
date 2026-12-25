// Fogbell Post Road — world definition: islands, landmarks, towers, docks.
// The archipelago is one continuous 2600x2600 world. Four regions:
// Gull Harbor (south, home), Pinewood Isle (west), Bellrocks (east),
// and the Misty Crown (north). Water separates them; a sailboat crosses it.

export const WORLD = { w: 2600, h: 2600 };

export const ISLANDS = [
  { id: 'harbor', name: 'Gull Harbor', cx: 1300, cy: 2150, rx: 430, ry: 300, peak: 46, hue: 'meadow' },
  { id: 'pine', name: 'Pinewood Isle', cx: 520, cy: 1250, rx: 400, ry: 430, peak: 88, hue: 'forest' },
  { id: 'bell', name: 'The Bellrocks', cx: 2120, cy: 1300, rx: 380, ry: 420, peak: 96, hue: 'rock' },
  { id: 'crown', name: 'Misty Crown', cx: 1300, cy: 430, rx: 470, ry: 320, peak: 120, hue: 'mist' },
];

// Smooth island height: 0 in open water, rising to peak at the centre,
// with a couple of low-frequency bumps so coasts are not perfect ellipses.
export function groundHeight(x, y) {
  let h = -14;
  for (const isl of ISLANDS) {
    const dx = (x - isl.cx) / isl.rx;
    const dy = (y - isl.cy) / isl.ry;
    const d = Math.sqrt(dx * dx + dy * dy);
    const wobble = 0.08 * Math.sin(Math.atan2(dy, dx) * 3 + isl.cx * 0.01);
    const t = Math.max(0, 1 - (d + wobble));
    const local = -14 + (isl.peak + 14) * Math.pow(t, 1.35);
    if (local > h) h = local;
  }
  return h;
}

export const isLand = (x, y) => groundHeight(x, y) > 2;
export const isWater = (x, y) => groundHeight(x, y) < -3;

// The three fogbell towers. Each needs a brass gear found nearby, then a
// repair at the tower door. Lighting all three opens the mail route.
export const TOWERS = [
  { id: 'pine-tower', dock: 'dock-pine', name: 'Pinewood Fogbell', x: 470, y: 1010, island: 'Pinewood Isle' },
  { id: 'bell-tower', dock: 'dock-bell', name: 'Bellrock Fogbell', x: 2180, y: 1060, island: 'The Bellrocks' },
  { id: 'crown-tower', dock: 'dock-crown', name: 'Crown Fogbell', x: 1300, y: 360, island: 'Misty Crown' },
];

export const GEARS = [
  { id: 'gear-pine', dock: 'dock-pine', x: 700, y: 1420, label: 'Brass gear (Pinewood shore)' },
  { id: 'gear-bell', dock: 'dock-bell', x: 1960, y: 1520, label: 'Brass gear (Bellrock shore)' },
  { id: 'gear-crown', dock: 'dock-crown', x: 1550, y: 520, label: 'Brass gear (Crown shore)' },
];

export const DOCKS = [
  { id: 'dock-harbor', landing: { x: 1300, y: 1995 }, x: 1300, y: 1935, name: 'Gull Harbor dock' },
  { id: 'dock-pine', landing: { x: 810, y: 1330 }, x: 880, y: 1330, name: 'Pinewood dock' },
  { id: 'dock-bell', landing: { x: 1830, y: 1400 }, x: 1760, y: 1400, name: 'Bellrock dock' },
  { id: 'dock-crown', landing: { x: 1300, y: 685 }, x: 1300, y: 745, name: 'Misty Crown dock' },
];

export const LANDMARKS = [
  { x: 1150, y: 2080, kind: 'house', label: 'Post house' },
  { x: 1420, y: 2200, kind: 'house', label: 'Ferry cottage' },
  { x: 1240, y: 2260, kind: 'lighthouse', label: 'Harbor light' },
  { x: 560, y: 1180, kind: 'ruin', label: 'Old sorting ruin', letter: 'Pinewood', note: 'Dad, the pines still sing in the rain.' },
  { x: 2050, y: 1230, kind: 'arch', label: 'Bell arch', letter: 'Bellrock', note: 'Your kite is safe under the arch.' },
  { x: 1120, y: 470, kind: 'shrine', label: 'Mist shrine', letter: 'Crown', note: 'I left the porch light on for you.' },
  { x: 1500, y: 300, kind: 'arch', label: 'Crown arch' },
];

export const LETTERS = LANDMARKS.filter(landmark => landmark.letter);

// The mail route the lost ship follows once every bell rings: a dashed
// line of channel buoys from the northern mist down to Gull Harbor.
// Approach from the east of Misty Crown, keeping the hull off the island.
export const SIGNAL = { x: 1420, y: 1080 };
export const MAIL_ROUTE = [
  { x: 1810, y: 140 }, { x: 1810, y: 530 }, { x: 1650, y: 790 },
  SIGNAL, { x: 1240, y: 1500 }, { x: 1300, y: 1835 },
];

export const START = { x: 1300, y: 2060 };
export const BOAT_START = { x: 1300, y: 1905 };

// Deterministic scatter (trees, rocks, grass tufts) so the world is the
// same on every load and in every screenshot.
export function scatterProps() {
  let seed = 20261224;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const props = [];
  for (let i = 0; i < 2600 && props.length < 720; i++) {
    const x = rnd() * WORLD.w;
    const y = rnd() * WORLD.h;
    const h = groundHeight(x, y);
    if (h < 4) continue;
    const nearTower = TOWERS.some(t => Math.hypot(t.x - x, t.y - y) < 90);
    const nearDock = DOCKS.some(d => Math.hypot(d.x - x, d.y - y) < 70);
    const nearLandmark = LANDMARKS.some(l => Math.hypot(l.x - x, l.y - y) < 52);
    const nearGear = GEARS.some(g => Math.hypot(g.x - x, g.y - y) < 38);
    if (nearTower || nearDock || nearLandmark || nearGear) continue;
    const forest = x < 950 && y > 800 && y < 1750;
    const rocky = x > 1700 && y > 850 && y < 1750;
    const kind = forest ? (rnd() < 0.82 ? 'pine' : 'rock')
      : rocky ? (rnd() < 0.55 ? 'rock' : 'pine')
      : (rnd() < 0.5 ? 'tree' : rnd() < 0.6 ? 'pine' : 'tuft');
    props.push({ x, y, h, kind, s: 0.75 + rnd() * 0.7, tone: rnd() });
  }
  props.sort((a, b) => a.y - b.y);
  return props;
}
