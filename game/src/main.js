// Fogbell Post Road — game logic.
// You are the Gull Harbor postkeeper. The mail ship is lost in the mist.
// Sail to three islands, find a brass gear on each shore, mend each
// fogbell tower, then ring the ship home along the buoy route.

import { WORLD, TOWERS, GEARS, DOCKS, MAIL_ROUTE, START, BOAT_START, groundHeight, scatterProps } from './world.js';
import { makeRenderer } from './render.js';
import { initAudio, toggleMute, sfx } from './audio.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const renderer = makeRenderer(canvas);
const params = new URLSearchParams(location.search);
const shot = params.get('shot');

const state = {
  screen: shot ? 'play' : 'title',
  mode: 'walk', // 'walk' | 'sail'
  time: 0,
  dayT: 0.32,
  zoom: 0.92,
  cam: { x: START.x, y: START.y },
  player: { x: START.x, y: START.y, face: 1, moving: false },
  boat: { x: BOAT_START.x, y: BOAT_START.y, heading: -Math.PI / 2, vx: 0, vy: 0 },
  ship: { x: MAIL_ROUTE[0].x, y: MAIL_ROUTE[0].y, heading: Math.PI / 2, active: false, leg: 0 },
  props: scatterProps(),
  gears: 0,
  gearsTaken: new Set(),
  towersLit: new Set(),
  bellsLit: 0,
  questText: '',
  prompt: '',
  toast: null,
  startedAt: null,
  winTime: '',
  repair: null,
};

const keys = new Set();
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  keys.add(k);
  initAudio();
  if (state.screen === 'title' && (k === 'enter' || k === ' ')) startGame();
  else if (state.screen === 'win' && k === 'r') location.reload();
  else if (k === 'e') interact();
  else if (k === 'm') toast(toggleMute() ? 'Sound off' : 'Sound on');
});
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('pointerdown', () => {
  initAudio();
  if (state.screen === 'title') startGame();
});

function startGame() {
  state.screen = 'play';
  state.startedAt = state.time;
  toast('Find a brass gear on each island shore ⚙');
  say('The mail ship is lost. Mend the three fogbell towers.');
}

function say(text) { statusEl.textContent = text; }
function toast(text) {
  state.toast = { text, until: state.time + 3.4 };
  say(text);
}

function questUpdate() {
  if (state.screen === 'win') {
    state.questText = 'Quest complete — the mail ship is home. Press R to sail again.';
  } else if (state.bellsLit >= 3) {
    state.questText = 'All fogbells ring! Follow the golden route — the mail ship is coming home.';
  } else {
    const next = TOWERS.find(t => !state.towersLit.has(t.id));
    state.questText = state.gears > 0
      ? `Carry the gear to the ${next.name} on ${next.island} and press E to mend it. (${state.bellsLit}/3 bells)`
      : `Sail to ${next.island}, find its brass gear ⚙ on the shore, mend the ${next.name}. (${state.bellsLit}/3)`;
  }
}

function nearest(list, x, y, maxDist) {
  let best = null, bestD = maxDist;
  for (const item of list) {
    const d = Math.hypot(item.x - x, item.y - y);
    if (d < bestD) { best = item; bestD = d; }
  }
  return best;
}

function interact() {
  if (state.screen !== 'play') return;
  if (state.mode === 'sail') {
    const dock = nearest(DOCKS, state.boat.x, state.boat.y, 150);
    if (!dock) { toast('Sail close to a dock to step ashore'); sfx.denied(); return; }
    state.mode = 'walk';
    // Step onto the nearest dry land beside the dock.
    let placed = false;
    for (let r = 20; r < 320 && !placed; r += 14) {
      for (let a = 0; a < Math.PI * 2; a += 0.35) {
        const x = dock.x + Math.cos(a) * r, y = dock.y + Math.sin(a) * r;
        if (groundHeight(x, y) > 3) { state.player.x = x; state.player.y = y; placed = true; break; }
      }
    }
    if (!placed) { state.player.x = dock.x; state.player.y = dock.y; }
    sfx.board();
    toast(`Ashore at ${dock.name}`);
    return;
  }
  const p = state.player;
  const gear = nearest(GEARS.filter(g => !state.gearsTaken.has(g.id)), p.x, p.y, 78);
  if (gear) {
    state.gearsTaken.add(gear.id);
    state.gears++;
    sfx.pickup();
    toast(`Picked up a brass gear ⚙ (${state.gears} carried)`);
    questUpdate();
    return;
  }
  const tower = nearest(TOWERS.filter(t => !state.towersLit.has(t.id)), p.x, p.y, 105);
  if (tower) {
    if (state.gears <= 0) {
      toast(`The ${tower.name} needs a brass gear ⚙ — search this island's shore`);
      sfx.denied();
      return;
    }
    state.gears--;
    state.towersLit.add(tower.id);
    state.bellsLit++;
    sfx.bell(state.bellsLit - 1);
    if (state.bellsLit >= 3) {
      state.ship.active = true;
      state.ship.leg = 0;
      toast('♪♪♪ All fogbells ring — the mail ship answers!');
    } else {
      toast(`♪ The ${tower.name} rings again! (${state.bellsLit}/3)`);
    }
    questUpdate();
    return;
  }
  if (Math.hypot(state.boat.x - p.x, state.boat.y - p.y) < 130) {
    state.mode = 'sail';
    sfx.board();
    toast('Aboard! WASD to sail, Shift for full sail');
  }
}

function promptUpdate() {
  state.prompt = '';
  if (state.screen !== 'play') return;
  if (state.mode === 'sail') {
    const dock = nearest(DOCKS, state.boat.x, state.boat.y, 150);
    if (dock) state.prompt = `E — step ashore at ${dock.name}`;
    return;
  }
  const p = state.player;
  if (nearest(GEARS.filter(g => !state.gearsTaken.has(g.id)), p.x, p.y, 78)) {
    state.prompt = 'E — pick up the brass gear ⚙';
  } else if (nearest(TOWERS.filter(t => !state.towersLit.has(t.id)), p.x, p.y, 105)) {
    state.prompt = state.gears > 0 ? 'E — mend the fogbell with a gear ⚙' : 'This fogbell needs a brass gear ⚙';
  } else if (Math.hypot(state.boat.x - p.x, state.boat.y - p.y) < 130) {
    state.prompt = 'E — board the sailboat ⛵';
  }
}

function inputVector() {
  let dx = 0, dy = 0;
  if (keys.has('a') || keys.has('arrowleft')) dx -= 1;
  if (keys.has('d') || keys.has('arrowright')) dx += 1;
  if (keys.has('w') || keys.has('arrowup')) dy -= 1;
  if (keys.has('s') || keys.has('arrowdown')) dy += 1;
  const len = Math.hypot(dx, dy) || 1;
  return { dx: dx / len, dy: dy / len, active: dx !== 0 || dy !== 0 };
}

function updateWalk(dt) {
  const { dx, dy, active } = inputVector();
  const p = state.player;
  p.moving = active;
  if (!active) return;
  if (dx !== 0) p.face = dx > 0 ? 1 : -1;
  const speed = (keys.has('shift') ? 300 : 185);
  const nx = p.x + dx * speed * dt;
  const ny = p.y + dy * speed * dt * 1.35; // compensate projection squash
  // Walk on land and shallow shore; deep water blocks (take the boat!).
  if (groundHeight(nx, p.y) > -1.5) p.x = nx;
  if (groundHeight(p.x, ny) > -1.5) p.y = ny;
  p.x = Math.max(30, Math.min(WORLD.w - 30, p.x));
  p.y = Math.max(30, Math.min(WORLD.h - 30, p.y));
}

function updateSail(dt) {
  const { dx, dy, active } = inputVector();
  const b = state.boat;
  const thrust = keys.has('shift') ? 340 : 215;
  if (active) {
    b.vx += dx * thrust * dt;
    b.vy += dy * thrust * dt * 1.35;
    b.heading = Math.atan2(dy, dx);
  }
  b.vx *= Math.pow(0.32, dt);
  b.vy *= Math.pow(0.32, dt);
  const nx = b.x + b.vx * dt;
  const ny = b.y + b.vy * dt;
  // Sail on water; shoals and beaches stop the hull gently.
  if (groundHeight(nx, b.y) < 1.5) b.x = nx; else b.vx *= -0.25;
  if (groundHeight(b.x, ny) < 1.5) b.y = ny; else b.vy *= -0.25;
  b.x = Math.max(40, Math.min(WORLD.w - 40, b.x));
  b.y = Math.max(40, Math.min(WORLD.h - 40, b.y));
  state.player.x = b.x;
  state.player.y = b.y;
}

function updateShip(dt) {
  const ship = state.ship;
  if (!ship.active || state.screen === 'win') return;
  const target = MAIL_ROUTE[Math.min(ship.leg + 1, MAIL_ROUTE.length - 1)];
  const dx = target.x - ship.x, dy = target.y - ship.y;
  const dist = Math.hypot(dx, dy);
  const speed = 128;
  if (dist < 26) {
    ship.leg++;
    if (ship.leg >= MAIL_ROUTE.length - 1) {
      state.screen = 'win';
      const secs = Math.max(1, Math.round(state.time - (state.startedAt ?? 0)));
      state.winTime = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
      sfx.fanfare();
      say('The mail ship is home. You win.');
      questUpdate();
      return;
    }
  } else {
    ship.x += (dx / dist) * speed * dt;
    ship.y += (dy / dist) * speed * dt;
    ship.heading = Math.atan2(dy, dx);
  }
}

let gullTimer = 6;
function update(dt) {
  state.time += dt;
  state.dayT = (state.dayT + dt / 240) % 1; // a full day every 4 minutes
  if (state.screen === 'play') {
    if (state.mode === 'walk') updateWalk(dt); else updateSail(dt);
    updateShip(dt);
    promptUpdate();
    gullTimer -= dt;
    if (gullTimer < 0) { gullTimer = 7 + Math.random() * 9; sfx.gull(); }
  }
  const focus = state.mode === 'sail' ? state.boat : state.player;
  const lookX = state.screen === 'title' ? 1300 : focus.x;
  const lookY = state.screen === 'title' ? 1500 : focus.y;
  state.cam.x += (lookX - state.cam.x) * Math.min(1, dt * 3.2);
  state.cam.y += (lookY - state.cam.y) * Math.min(1, dt * 3.2);
  const { W } = renderer.size();
  state.zoom = W < 640 ? 0.62 : 0.92;
}

// Screenshot staging: ?shot=cover|sail|tower|win frames a real moment of
// the game (same code paths, posed state) for the dossier screenshots.
function stageShot(name) {
  state.screen = 'play';
  state.startedAt = 0;
  if (name === 'cover') {
    state.dayT = 0.34;
    state.player.x = 1300; state.player.y = 2060;
    state.cam.x = 1300; state.cam.y = 1780;
    state.toast = { text: 'Mend the three fogbells ♪', until: 9999 };
  } else if (name === 'sail') {
    state.dayT = 0.42;
    state.mode = 'sail';
    state.boat.x = 1300; state.boat.y = 1300; state.boat.heading = -0.6;
    state.player.x = 1300; state.player.y = 1300;
    state.cam.x = 1300; state.cam.y = 1240;
    state.gears = 1;
    state.toast = { text: 'Full sail for Pinewood Isle ⛵', until: 9999 };
  } else if (name === 'tower') {
    state.dayT = 0.78;
    state.towersLit.add('pine-tower');
    state.bellsLit = 1;
    state.gearsTaken.add('gear-pine');
    state.player.x = 545; state.player.y = 1090;
    state.boat.x = 880; state.boat.y = 1280;
    state.cam.x = 500; state.cam.y = 1040;
    state.toast = { text: '♪ The Pinewood Fogbell rings again! (1/3)', until: 9999 };
  } else if (name === 'win') {
    state.dayT = 0.62;
    TOWERS.forEach(t => state.towersLit.add(t.id));
    GEARS.forEach(g => state.gearsTaken.add(g.id));
    state.bellsLit = 3;
    state.ship.active = true;
    state.ship.x = 1290; state.ship.y = 1620; state.ship.heading = Math.PI / 2;
    state.mode = 'sail';
    state.boat.x = 1120; state.boat.y = 1700; state.boat.heading = 0.7;
    state.player.x = 1120; state.player.y = 1700;
    state.cam.x = 1240; state.cam.y = 1660;
    state.screen = 'win';
    state.winTime = '6:42';
  }
  questUpdate();
  promptUpdate();
}

if (shot) stageShot(shot);
questUpdate();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!shot) update(dt);
  else state.time += dt;
  renderer.draw(state);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Exposed for local playtesting and screenshot staging checks.
window.__fogbell = { state, interact, startGame };
