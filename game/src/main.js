// Fogbell Post Road — game logic.
// You are the Gull Harbor postkeeper. The mail ship is lost in the mist.
// Sail to three islands, find a brass gear on each shore, mend each
// fogbell tower, then ring the ship home along the buoy route.

import { WORLD, TOWERS, GEARS, DOCKS, LETTERS, SIGNAL, MAIL_ROUTE, START, BOAT_START, groundHeight, scatterProps } from './world.js';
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
  letters: new Set(),
  towersLit: new Set(),
  bellsLit: 0,
  questText: '',
  prompt: '',
  toast: null,
  startedAt: null,
  winTime: '',
  dock: DOCKS[0],
  target: null,
  signaled: false,
  mailGuide: false,
  gust: 0,
  recharge: 0,
};

const keys = new Set();
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (e.repeat) return;
  keys.add(k);
  initAudio();
  if (state.screen === 'title' && (k === 'enter' || k === ' ')) startGame();
  else if (state.screen === 'win' && k === 'r') location.reload();
  else if (state.screen === 'play' && !state.signaled && state.letters.size < LETTERS.length && k === 'l') {
    state.mailGuide = !state.mailGuide;
    toast(state.mailGuide ? 'Letter hunt • L restores the bell route' : 'Following the bell route');
  } else if (k === ' ' && state.mode === 'sail' && !state.signaled && !state.recharge) {
    state.gust = 1.2;
    state.recharge = 7 - state.letters.size;
    sfx.pickup();
  }
  else if (k === 'e') interact();
  else if (k === 'm') toast(toggleMute() ? 'Sound off' : 'Sound on');
});
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());
canvas.addEventListener('pointerdown', () => {
  initAudio();
  if (state.screen === 'title') startGame();
  else if (state.screen === 'play') interact();
});

function startGame() {
  state.screen = 'play';
  state.startedAt = state.time;
  toast('Follow the gold needle • W to walk, E to board');
}

function say(text) { statusEl.textContent = text; }
function toast(text) {
  state.toast = { text, until: state.time + 3.4 };
  say(text);
}

function guide(target, text) {
  state.target = target;
  state.questText = text;
}

function questUpdate() {
  if (state.screen === 'win') return guide(null, 'The mail ship is home.');
  if (state.signaled) return guide(null, 'Signal received! Watch the ship sail home.');
  const { boat, dock, gearsTaken, towersLit } = state;
  if (state.mailGuide && state.letters.size < LETTERS.length) {
    const remaining = LETTERS.filter(l => !state.letters.has(l.letter));
    const port = l => nearest(DOCKS, l.x, l.y, Infinity);
    const local = remaining.find(l => port(l) === dock);
    if (state.mode === 'walk') {
      if (local) return guide(local, 'Recover the letter at ' + local.label + '.');
      return guide(boat, 'Board to search the next island.');
    }
    const destination = nearest(remaining.map(port), boat.x, boat.y, Infinity);
    return guide(destination, 'Lost mail • Land at ' + destination.name);
  }
  const missing = g => !gearsTaken.has(g.id);
  const broken = t => !towersLit.has(t.id);
  if (state.mode === 'walk') {
    const gear = GEARS.find(g => g.dock === dock.id && missing(g));
    const tower = TOWERS.find(t => t.dock === dock.id && broken(t));
    if (gear) return guide(gear, 'Collect the brass gear on this shore.');
    if (tower && state.gears) return guide(tower, 'Mend the ' + tower.name + ' with E.');
    if (tower) return guide(boat, 'Sail to another shore for a spare gear.');
    return guide(boat, dock === DOCKS[0] ? 'Walk to the boat. Press E to board.' : 'Return to your boat and press E.');
  }
  if (state.bellsLit === TOWERS.length) return guide(SIGNAL, 'Sail to the gold buoy. Press E to signal.');
  // Gears are interchangeable. A shore with an uncollected gear remains
  // useful even if the player already fixed its bell with a spare.
  const options = DOCKS.filter(d => GEARS.some(g => g.dock === d.id && missing(g))
    || (state.gears && TOWERS.some(t => t.dock === d.id && broken(t))));
  const next = nearest(options, boat.x, boat.y, Infinity);
  guide(next, 'Sail to ' + next.name + '. Press E to land.');
}

function nearest(list, x, y, maxDist) {
  let best = null, bestD = maxDist;
  for (const item of list) {
    const d = Math.hypot(item.x - x, item.y - y);
    if (d < bestD) { best = item; bestD = d; }
  }
  return best;
}

// The prompt and the action use the exact same target and reach.
function action() {
  if (state.screen !== 'play' || state.signaled) return null;
  if (state.mode === 'sail') {
    const { x, y } = state.boat;
    if (state.bellsLit === TOWERS.length && Math.hypot(x - SIGNAL.x, y - SIGNAL.y) < 160) {
      return { signal: true, text: 'E  ·  Signal the mail ship' };
    }
    const dock = nearest(DOCKS, x, y, 150);
    return dock && { dock, text: 'E  ·  Land at ' + dock.name };
  }
  const { x, y } = state.player;
  const gear = nearest(GEARS.filter(g => !state.gearsTaken.has(g.id)), x, y, 78);
  if (gear) return { gear, text: 'E  ·  Pick up brass gear' };
  const tower = nearest(TOWERS.filter(t => !state.towersLit.has(t.id)), x, y, 105);
  if (tower) return { tower, text: state.gears ? 'E  ·  Mend the fogbell' : 'Bring a brass gear here' };
  const letter = nearest(LETTERS.filter(l => !state.letters.has(l.letter)), x, y, 74);
  if (letter) return { letter, text: 'E  ·  Recover the ' + letter.letter + ' letter' };
  if (Math.hypot(state.boat.x - x, state.boat.y - y) < 130)
    return { board: true, text: 'E  ·  Board the sailboat' };
  return null;
}

function interact() {
  if (state.screen !== 'play' || state.signaled) return;
  const { signal, dock, gear, tower, letter, board } = action() || {};
  if (signal) {
    state.signaled = true;
    state.boat.vx = state.boat.vy = 0;
    sfx.bell(2);
    toast('Signal sent! The way home is clear.');
  } else if (dock) {
    state.mode = 'walk';
    state.dock = dock;
    // Snap the hull as well as the passenger, even at the outer edge
    // of the landing zone. Each dry landing is within boarding range.
    Object.assign(state.boat, { x: dock.x, y: dock.y, vx: 0, vy: 0 });
    Object.assign(state.player, dock.landing, { moving: false });
    sfx.board();
    toast(dock !== DOCKS[0] && !state.letters.size
      ? 'Optional: find letters at old landmarks.' : 'Ashore at ' + dock.name);
  } else if (gear) {
    state.gearsTaken.add(gear.id);
    state.gears++;
    sfx.pickup();
    toast('Brass gear collected');
  } else if (tower) {
    if (!state.gears) {
      toast(state.questText);
      sfx.denied();
      return;
    }
    state.gears--;
    state.towersLit.add(tower.id);
    state.bellsLit++;
    sfx.bell(state.bellsLit - 1);
    if (state.bellsLit === TOWERS.length) {
      state.ship.active = true;
      toast('All bells ring! Sail to the gold buoy.');
    } else toast(tower.name + ' rings again!');
  } else if (letter) {
    state.letters.add(letter.letter);
    if (state.letters.size === LETTERS.length) state.mailGuide = false;
    sfx.pickup();
    toast('“' + letter.note + '”');
  } else if (board) {
    state.mode = 'sail';
    Object.assign(state.player, { x: state.boat.x, y: state.boat.y, moving: false });
    sfx.board();
    toast(state.ship.active ? 'Meet the ship at the gold buoy.' : 'Choose any island. Shift for full sail.');
  } else {
    toast(state.questText);
    return;
  }
  questUpdate();
  promptUpdate();
}

function promptUpdate() {
  state.prompt = action()?.text || '';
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
  const thrust = state.gust > 0 ? 660 : keys.has('shift') ? 340 : 215;
  // A counter-steer sheds momentum before accelerating in the new direction.
  if (dx * b.vx < 0) b.vx *= Math.exp(-5 * dt);
  if (dy * b.vy < 0) b.vy *= Math.exp(-5 * dt);
  if (active) {
    b.vx += dx * thrust * dt;
    b.vy += dy * thrust * dt * 1.35;
    b.heading = Math.atan2(dy, dx);
  }
  // Shorter coast when the helm is released, for precise docking.
  const drag = Math.pow(active ? 0.32 : 0.018, dt);
  b.vx *= drag;
  b.vy *= drag;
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
  if (MAIL_ROUTE[ship.leg] === SIGNAL && !state.signaled) return;
  const target = MAIL_ROUTE[ship.leg + 1];
  const dx = target.x - ship.x, dy = target.y - ship.y;
  const dist = Math.hypot(dx, dy);
  const speed = state.signaled ? 180 : 128;
  if (dist <= speed * dt) {
    ship.x = target.x; ship.y = target.y;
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
    if (!state.signaled) {
      state.gust = Math.max(0, state.gust - dt);
      state.recharge = Math.max(0, state.recharge - dt);
      if (state.mode === 'walk') updateWalk(dt); else updateSail(dt);
      questUpdate();
    }
    updateShip(dt);
    promptUpdate();
    gullTimer -= dt;
    if (gullTimer < 0) { gullTimer = 7 + Math.random() * 9; sfx.gull(); }
  }
  const focus = state.signaled ? state.ship : state.mode === 'sail' ? state.boat : state.player;
  const lookX = state.screen === 'title' ? 1300 : focus.x;
  // Leave sky above the returning ship for the voyage summary.
  const lookY = state.screen === 'title' ? 1500 : focus.y - (state.signaled ? 185 : 0);
  state.cam.x += (lookX - state.cam.x) * Math.min(1, dt * 3.2);
  state.cam.y += (lookY - state.cam.y) * Math.min(1, dt * 3.2);
  const { W } = renderer.size();
  const zoom = W < 640 ? 0.62 : state.mode === 'walk' && state.screen === 'play' ? 1.22 : 0.92;
  state.zoom += (zoom - state.zoom) * Math.min(1, dt * 4);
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
    state.toast = { text: 'Choose any island. Shift for full sail.', until: 9999 };
  } else if (name === 'tower') {
    state.dayT = 0.78;
    state.dock = DOCKS[1];
    state.towersLit.add('pine-tower');
    state.bellsLit = 1;
    state.gearsTaken.add('gear-pine');
    state.player.x = 545; state.player.y = 1090;
    state.boat.x = 880; state.boat.y = 1330;
    state.cam.x = 500; state.cam.y = 1040;
    state.toast = { text: '♪ The Pinewood Fogbell rings again! (1/3)', until: 9999 };
  } else if (name === 'win') {
    state.dayT = 0.62;
    TOWERS.forEach(t => state.towersLit.add(t.id));
    GEARS.forEach(g => state.gearsTaken.add(g.id));
    state.bellsLit = 3;
    state.ship.active = true;
    state.signaled = true;
    state.ship.x = 1300; state.ship.y = 1835; state.ship.heading = Math.PI / 2;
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
