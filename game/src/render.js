// Fogbell Post Road — renderer. A soft isometric projection over a
// heightfield archipelago: faceted low-poly terrain, gradient sea,
// day cycle, drifting mist, and a HUD with quest panel and route map.

import { WORLD, ISLANDS, TOWERS, GEARS, DOCKS, LANDMARKS, LETTERS, SIGNAL, MAIL_ROUTE, groundHeight } from './world.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

function mix(c1, c2, t) {
  return [0, 1, 2].map(i => Math.round(lerp(c1[i], c2[i], t)));
}
const rgb = c => `rgb(${c[0]},${c[1]},${c[2]})`;

// Daylight palette keyframes across one in-game day (t in 0..1).
function daylight(t) {
  const sun = Math.sin(t * Math.PI * 2 - Math.PI / 2) * 0.5 + 0.5; // 0 night, 1 noon
  return {
    sun,
    sky: mix([16, 28, 52], [150, 205, 235], sun),
    seaDeep: mix([10, 38, 62], [24, 110, 150], sun),
    seaShallow: mix([18, 70, 92], [86, 190, 196], sun),
    tint: 0.45 + 0.55 * sun,
  };
}

// Clip each triangle at the actual shore heights. Keep the projected
// mesh in world space so camera motion and daylight never resample it.
function terrainMesh(island) {
  const step = 26;
  const layers = [
    [-11, [69, 180, 183]], [-7, [103, 207, 192]], [-3, [211, 246, 219]],
    [-1.5, [245, 219, 161]], [3.5, [137, 194, 104]],
    [9, [102, 176, 99]], [24, [68, 147, 92]], [48, [91, 131, 106]],
    [78, [152, 148, 137]], [101, [233, 239, 235]],
  ].map(([level, color]) => ({ level, color, paths: new Map() }));

  function triangle(points) {
    const high = Math.max(...points.map(p => p.h));
    const low = Math.min(...points.map(p => p.h));
    // A face entirely above a contour hides every lower band.
    for (let i = layers.length - 1; i >= 0; i--) {
      const { level, paths } = layers[i];
      if (high < level) continue;
      const shade = level < 0 ? 0 : Math.round((points[0].h - points[1].h) / 4);
      if (!paths.has(shade)) paths.set(shade, new Path2D());
      const path = paths.get(shade);
      let first = true;
      function vertex(x, y, h) {
        const sy = y * 0.62 - Math.max(h, 0);
        if (first) path.moveTo(x, sy); else path.lineTo(x, sy);
        first = false;
      }
      let prev = points[2];
      for (const pt of points) {
        if ((prev.h < level) !== (pt.h < level)) {
          const t = (level - prev.h) / (pt.h - prev.h);
          vertex(lerp(prev.x, pt.x, t), lerp(prev.y, pt.y, t), level);
        }
        if (pt.h >= level) vertex(pt.x, pt.y, pt.h);
        prev = pt;
      }
      path.closePath();
      if (low >= level) break;
    }
  }
  const { cx, cy, rx, ry } = island;
  let prev;
  for (let y = cy - ry - 50; y <= cy + ry + 60; y += step) {
    const row = [];
    for (let x = cx - rx - 50; x <= cx + rx + 60; x += step) {
      const i = row.length;
      row.push({ x, y, h: groundHeight(x, y) });
      if (!prev || !i) continue;
      triangle([prev[i - 1], prev[i], row[i - 1]]);
      triangle([row[i], row[i - 1], prev[i]]);
    }
    prev = row;
  }
  // Rasterize once. Re-stroking thousands of edges on every frame
  // costs more than the height sampling it replaces in software Chrome.
  const tile = document.createElement('canvas');
  tile.width = (rx + 60) * 2;
  tile.height = Math.ceil((ry + 60) * 1.24);
  const brush = tile.getContext('2d');
  brush.translate(tile.width / 2 - cx, tile.height / 2 - cy * 0.62);
  brush.lineWidth = 1.25;
  brush.lineJoin = 'round';
  for (const { color, paths } of layers) {
    for (const [shade, path] of paths) {
      const tint = 1 + clamp(shade, -3, 3) * 0.038;
      brush.fillStyle = brush.strokeStyle = rgb(color.map(v => Math.round(v * tint)));
      brush.fill(path);
      brush.stroke(path);
    }
  }
  return { island, tile };
}

export function makeRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const terrain = ISLANDS.map(terrainMesh);
  let W = 0, H = 0, dpr = 1;

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();
  window.addEventListener('resize', resize);

  // Project world -> screen. Ground plane is squashed (0.62) for the
  // isometric feel; height lifts points up the screen.
  function project(state, x, y, h = 0) {
    const z = state.zoom;
    return {
      x: (x - state.cam.x) * z + W / 2,
      y: (y - state.cam.y) * 0.62 * z - h * z + H / 2,
    };
  }

  function drawSea(state, light) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, rgb(light.seaShallow));
    g.addColorStop(1, rgb(light.seaDeep));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // Moving wave sparkles, denser near the camera focus.
    ctx.strokeStyle = `rgba(255,255,255,${0.10 + 0.14 * light.sun})`;
    ctx.lineWidth = 1.4;
    const t = state.time;
    for (let i = 0; i < 90; i++) {
      const wx = state.cam.x + Math.sin(i * 127.1) * 900;
      const wy = state.cam.y + Math.cos(i * 311.7) * 900;
      if (groundHeight(wx, wy) > 0) continue;
      const p = project(state, wx, wy, 0);
      const len = 14 + 10 * Math.sin(t * 1.6 + i);
      ctx.beginPath();
      ctx.moveTo(p.x - len / 2, p.y + Math.sin(t * 2 + i * 2.3) * 2);
      ctx.lineTo(p.x + len / 2, p.y + Math.sin(t * 2 + i * 2.3) * 2);
      ctx.stroke();
    }
  }

  function drawTerrain(state, light) {
    const z = state.zoom;
    for (const { island, tile } of terrain) {
      const { x, y } = project(state, island.cx, island.cy);
      const w = tile.width * z, h = tile.height * z;
      if (x + w / 2 < 0 || y + h / 2 < 0 || x - w / 2 > W || y - h / 2 > H) continue;
      ctx.drawImage(tile, x - w / 2, y - h / 2, w, h);
    }
    ctx.fillStyle = 'rgba(9,24,56,' + (1 - light.tint) + ')';
    ctx.fillRect(0, 0, W, H);
  }

  function drawRouteBuoys(state) {
    // Channel buoys along the mail route; they light up tower by tower.
    ctx.save();
    ctx.setLineDash([7, 9]);
    ctx.strokeStyle = state.bellsLit >= 3 ? 'rgba(255,214,120,0.95)' : 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    MAIL_ROUTE.forEach((pt, i) => {
      const p = project(state, pt.x, pt.y, 0);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    ctx.setLineDash([]);
    for (const pt of MAIL_ROUTE) {
      const p = project(state, pt.x, pt.y, 0);
      const bob = Math.sin(state.time * 2.2 + pt.x * 0.01) * 3;
      const signal = pt === SIGNAL && state.ship.active;
      if (signal) {
        const r = 32 + 12 * Math.sin(state.time * 3);
        ctx.strokeStyle = '#ffe099';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.5, 0, 0, Math.PI * 2); ctx.stroke();
        if (!state.signaled) label(p, 'Signal buoy', -40);
      }
      ctx.fillStyle = signal ? '#ffc13b' : '#e4572e';
      ctx.beginPath(); ctx.arc(p.x, p.y + bob, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff3d6';
      ctx.beginPath(); ctx.arc(p.x, p.y + bob - 6, 3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function shadow(p, r) {
    ctx.fillStyle = 'rgba(20,40,30,0.25)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.36, 0, 0, Math.PI * 2); ctx.fill();
  }

  function drawProp(state, prop, light) {
    const p = project(state, prop.x, prop.y, Math.max(0, prop.h));
    if (p.x < -60 || p.x > W + 60 || p.y < -120 || p.y > H + 60) return;
    const s = prop.s * state.zoom;
    shadow(p, 13 * s);
    if (prop.kind === 'pine') {
      ctx.fillStyle = '#6b4a2f';
      ctx.fillRect(p.x - 2.4 * s, p.y - 12 * s, 4.8 * s, 12 * s);
      const greens = [[38, 110, 66], [46, 132, 76], [58, 152, 88]];
      greens.forEach((g, i) => {
        const wdt = (26 - i * 6) * s, top = p.y - (34 + i * 15) * s, bot = p.y - (10 + i * 13) * s;
        ctx.fillStyle = rgb(g.map(v => v * light.tint));
        ctx.beginPath();
        ctx.moveTo(p.x - wdt / 2, bot); ctx.lineTo(p.x + wdt / 2, bot); ctx.lineTo(p.x, top);
        ctx.closePath(); ctx.fill();
      });
    } else if (prop.kind === 'tree') {
      ctx.fillStyle = '#7a5636';
      ctx.fillRect(p.x - 2.6 * s, p.y - 16 * s, 5.2 * s, 16 * s);
      const c = mix([70, 160, 80], [130, 195, 90], prop.tone).map(v => v * light.tint);
      ctx.fillStyle = rgb(c);
      [[0, -30, 17], [-12, -22, 12], [12, -22, 12]].forEach(([dx, dy, r]) => {
        ctx.beginPath(); ctx.arc(p.x + dx * s, p.y + dy * s, r * s, 0, Math.PI * 2); ctx.fill();
      });
    } else if (prop.kind === 'rock') {
      const c = [128, 126, 120].map(v => v * light.tint);
      ctx.fillStyle = rgb(c);
      ctx.beginPath();
      ctx.moveTo(p.x - 15 * s, p.y); ctx.lineTo(p.x - 6 * s, p.y - 18 * s);
      ctx.lineTo(p.x + 7 * s, p.y - 22 * s); ctx.lineTo(p.x + 15 * s, p.y);
      ctx.closePath(); ctx.fill();
    } else {
      ctx.strokeStyle = rgb([90, 175, 95].map(v => v * light.tint));
      ctx.lineWidth = 2 * s;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(p.x + i * 5 * s, p.y);
        ctx.lineTo(p.x + i * 8 * s, p.y - 11 * s);
        ctx.stroke();
      }
    }
  }

  const labels = [];
  function label(p, text, dy = -64) {
    labels.push({ x: p.x, y: p.y + dy, text });
  }

  function drawLabels(state) {
    const actor = state.signaled ? state.ship : state.player;
    const focus = project(state, actor.x, actor.y, Math.max(0, groundHeight(actor.x, actor.y)));
    const { gap, width, size } = hudLayout();
    const occupied = [];
    ctx.font = '600 13px system-ui, sans-serif';
    for (const { x, y, text } of labels) {
      const half = ctx.measureText(text).width / 2 + 8;
      if (x - half < 4 || x + half > W - 4 || y < 14 || y > H - 14) continue;
      const toast = state.toast && state.time < state.toast.until;
      if (y > H - gap - 52 - (state.prompt ? 46 : 0) - (toast ? 46 : 0)) continue;
      if (x - half < width + gap + 4 && y < gap + 139) continue;
      if (x + half > W - gap - size - 4 && y < gap + size + 26) continue;
      if (Math.abs(x - focus.x) < half + 18 && y > focus.y - 75 && y < focus.y + 16) continue;
      if (occupied.some(o => Math.abs(o.x - x) < half + o.half + 4 && Math.abs(o.y - y) < 25)) continue;
      occupied.push({ x, y, half });
      drawLabel(x, y, text, half);
    }
  }

  function drawLabel(x, y, text, half) {
    ctx.fillStyle = 'rgba(10,30,42,0.72)';
    ctx.beginPath(); ctx.roundRect(x - half, y - 12, half * 2, 22, 11); ctx.fill();
    ctx.fillStyle = '#ffeec4';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y - 1);
  }

  function drawTower(state, tower, lit, light) {
    const h = groundHeight(tower.x, tower.y);
    const p = project(state, tower.x, tower.y, Math.max(0, h));
    const z = state.zoom;
    shadow(p, 30 * z);
    // Each beacon has its own silhouette and livery.
    const pine = tower.id === 'pine-tower', crown = tower.id === 'crown-tower';
    const enamel = pine ? '#15765e' : crown ? '#68489c' : '#c74627';
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(z, z);
    ctx.fillStyle = enamel;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side, 1);
      ctx.beginPath();
      ctx.moveTo(10, -88);
      ctx.lineTo(crown ? 38 : 26, crown ? -122 : -70);
      ctx.lineTo(pine ? 50 : 34, -12);
      ctx.lineTo(12, 0);
      ctx.fill();
      ctx.fillStyle = '#ffe097';
      ctx.fillRect(19, -64, 7, 30);
      ctx.restore();
    }
    ctx.restore();
    // Stone shaft with a warm window, bell chamber and copper roof.
    ctx.fillStyle = rgb([168, 158, 146].map(v => v * light.tint));
    ctx.beginPath();
    ctx.moveTo(p.x - 20 * z, p.y); ctx.lineTo(p.x - 14 * z, p.y - 92 * z);
    ctx.lineTo(p.x + 14 * z, p.y - 92 * z); ctx.lineTo(p.x + 20 * z, p.y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = rgb([140, 130, 118].map(v => v * light.tint));
    ctx.fillRect(p.x - 17 * z, p.y - 116 * z, 34 * z, 26 * z);
    ctx.fillStyle = lit ? '#ffd76a' : '#5a5148';
    ctx.beginPath(); ctx.arc(p.x, p.y - 103 * z, 8 * z, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = enamel;
    ctx.beginPath();
    ctx.moveTo(p.x - 24 * z, p.y - 116 * z); ctx.lineTo(p.x + 24 * z, p.y - 116 * z);
    ctx.lineTo(p.x, p.y - 148 * z); ctx.closePath(); ctx.fill();
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(z, z);
    ctx.fillStyle = enamel;
    for (const y of [-84, -33]) ctx.fillRect(-21, y, 42, 8);
    ctx.fillStyle = '#ffdb84';
    ctx.fillRect(-24, -118, 48, 3);
    ctx.fillRect(-1, -158, 2, 18);
    ctx.beginPath();
    ctx.moveTo(0, -158);
    ctx.lineTo(38, -151 + 3 * Math.sin(state.time * 4));
    ctx.lineTo(0, -145);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = lit ? '#ffe9a8' : '#3c3a36';
    ctx.fillRect(p.x - 5 * z, p.y - 62 * z, 10 * z, 16 * z);
    if (lit) {
      const pulse = 0.5 + 0.5 * Math.sin(state.time * 2.4);
      const grad = ctx.createRadialGradient(p.x, p.y - 103 * z, 4, p.x, p.y - 103 * z, 90 * z);
      grad.addColorStop(0, `rgba(255,215,106,${0.5 + 0.25 * pulse})`);
      grad.addColorStop(1, 'rgba(255,215,106,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(p.x, p.y - 103 * z, 90 * z, 0, Math.PI * 2); ctx.fill();
      // Ringing arcs.
      ctx.strokeStyle = `rgba(255,231,160,${0.7 - pulse * 0.4})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(p.x, p.y - 103 * z, (26 + pulse * 30) * z, -0.9, 0.9); ctx.stroke();
      ctx.beginPath(); ctx.arc(p.x, p.y - 103 * z, (26 + pulse * 30) * z, Math.PI - 0.9, Math.PI + 0.9); ctx.stroke();
    }
    label(p, `${lit ? '♪ ' : ''}${tower.name}`, -168 * z);
  }

  function drawLandmark(state, lm, light) {
    const h = groundHeight(lm.x, lm.y);
    const p = project(state, lm.x, lm.y, Math.max(0, h));
    const z = state.zoom;
    if (p.x < -90 || p.x > W + 90 || p.y < -160 || p.y > H + 60) return;
    shadow(p, 24 * z);
    if (lm.kind === 'house') {
      ctx.fillStyle = rgb([244, 231, 205].map(v => v * light.tint));
      ctx.fillRect(p.x - 24 * z, p.y - 34 * z, 48 * z, 34 * z);
      ctx.fillStyle = rgb([196, 84, 60].map(v => v * light.tint));
      ctx.beginPath();
      ctx.moveTo(p.x - 30 * z, p.y - 34 * z); ctx.lineTo(p.x + 30 * z, p.y - 34 * z);
      ctx.lineTo(p.x, p.y - 58 * z); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffd76a';
      ctx.fillRect(p.x - 6 * z, p.y - 22 * z, 12 * z, 22 * z);
    } else if (lm.kind === 'lighthouse') {
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = rgb((i % 2 ? [220, 80, 70] : [245, 242, 235]).map(v => v * light.tint));
        ctx.fillRect(p.x - (13 - i * 1.6) * z, p.y - (i + 1) * 26 * z, (26 - i * 3.2) * z, 26 * z);
      }
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.arc(p.x, p.y - 112 * z, 8 * z, 0, Math.PI * 2); ctx.fill();
    } else if (lm.kind === 'arch') {
      ctx.strokeStyle = rgb([150, 144, 134].map(v => v * light.tint));
      ctx.lineWidth = 11 * z;
      ctx.beginPath(); ctx.arc(p.x, p.y, 30 * z, Math.PI, 0); ctx.stroke();
    } else if (lm.kind === 'ruin') {
      ctx.fillStyle = rgb([156, 148, 136].map(v => v * light.tint));
      [-26, -9, 9, 26].forEach((dx, i) => {
        const hh = [44, 62, 52, 36][i] * z;
        ctx.fillRect(p.x + dx * z - 5 * z, p.y - hh, 10 * z, hh);
      });
      ctx.fillRect(p.x - 34 * z, p.y - 68 * z, 68 * z, 9 * z);
    } else {
      ctx.fillStyle = rgb([120, 170, 170].map(v => v * light.tint));
      ctx.beginPath();
      ctx.moveTo(p.x - 20 * z, p.y); ctx.lineTo(p.x, p.y - 46 * z); ctx.lineTo(p.x + 20 * z, p.y);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.arc(p.x, p.y - 30 * z, 6 * z, 0, Math.PI * 2); ctx.fill();
    }
    label(p, lm.label, (lm.kind === 'lighthouse' ? -140 : -84) * z);
  }

  function drawLetters(state) {
    for (const site of LETTERS) {
      if (state.letters.has(site.letter)) continue;
      const p = project(state, site.x, site.y, groundHeight(site.x, site.y));
      const y = p.y - 19 + Math.sin(state.time * 3 + site.y) * 3;
      ctx.fillStyle = '#fff1c3';
      ctx.strokeStyle = '#783924';
      ctx.lineWidth = 1.5;
      ctx.fillRect(p.x - 12, y - 8, 24, 16);
      ctx.strokeRect(p.x - 12, y - 8, 24, 16);
      ctx.beginPath();
      ctx.moveTo(p.x - 12, y - 8); ctx.lineTo(p.x, y + 1); ctx.lineTo(p.x + 12, y - 8);
      ctx.stroke();
      ctx.fillStyle = '#de5335';
      ctx.beginPath(); ctx.arc(p.x, y + 1, 3.2, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawDock(state, dock) {
    const p = project(state, dock.x, dock.y, 0);
    const z = state.zoom;
    const end = project(state, dock.landing.x, dock.landing.y);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.atan2(end.y - p.y, end.x - p.x));
    const length = Math.hypot(end.x - p.x, end.y - p.y);
    ctx.fillStyle = '#70452e';
    ctx.fillRect(0, -9 * z, length, 18 * z);
    ctx.fillStyle = '#d6a069';
    for (let i = 0; i < length; i += 8 * z) ctx.fillRect(i, -10 * z, 7 * z, 20 * z);
    ctx.restore();
    ctx.fillStyle = '#8a6844';
    ctx.fillRect(p.x - 34 * z, p.y - 6 * z, 68 * z, 12 * z);
    ctx.fillStyle = '#75552f';
    for (let i = -3; i <= 3; i++) ctx.fillRect(p.x + i * 10 * z - 1.5 * z, p.y - 6 * z, 3 * z, 12 * z);
    label(p, dock.name, -92 * z);
  }

  function drawBoat(state, boat, big = false) {
    const p = project(state, boat.x, boat.y, 0);
    const z = state.zoom * (big ? 2.1 : 1);
    const bob = Math.sin(state.time * 2 + boat.x * 0.01) * 2.4;
    const dir = boat.heading || 0;
    const flip = Math.cos(dir) < 0 ? -1 : 1;
    const speed = big ? (state.signaled || MAIL_ROUTE[boat.leg] !== SIGNAL ? 140 : 0)
      : Math.hypot(boat.vx, boat.vy);
    if (state.screen === 'play' && speed > 15) {
      ctx.save();
      ctx.translate(p.x, p.y + 6);
      ctx.scale(z, z * 0.62);
      ctx.rotate(big ? dir : Math.atan2(boat.vy, boat.vx));
      for (let i = 0; i < 6; i++) {
        const t = ((state.time * 1.6 + i / 6) % 1);
        const x = -14 - t * Math.min(speed * 0.48, 124);
        ctx.strokeStyle = 'rgba(230,255,247,' + (0.72 * (1 - t)) + ')';
        ctx.lineWidth = 3 - t;
        ctx.beginPath();
        ctx.moveTo(x - 15, -14 - 26 * t);
        ctx.quadraticCurveTo(x + 12, 0, x - 15, 14 + 26 * t);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.save();
    ctx.translate(p.x, p.y + bob);
    ctx.scale(flip * z, z);
    ctx.fillStyle = 'rgba(10,40,55,0.3)';
    ctx.beginPath(); ctx.ellipse(0, 8, 34, 9, 0, 0, Math.PI * 2); ctx.fill();
    // Hull
    ctx.fillStyle = big ? '#7a4a2e' : '#a05a34';
    ctx.beginPath();
    ctx.moveTo(-34, -4); ctx.lineTo(38, -4); ctx.lineTo(26, 10); ctx.lineTo(-22, 10);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c47b4a';
    ctx.fillRect(-34, -9, 72, 6);
    // Mast and sail
    ctx.strokeStyle = '#5e3d24'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(0, -64); ctx.stroke();
    const billow = 6 + Math.sin(state.time * 2.6) * 2.4;
    ctx.fillStyle = '#fff6e0';
    ctx.beginPath();
    ctx.moveTo(2, -62);
    ctx.quadraticCurveTo(26 + billow, -38, 3, -12);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e4572e';
    ctx.beginPath();
    ctx.moveTo(0, -64); ctx.lineTo(18, -59); ctx.lineTo(0, -54);
    ctx.closePath(); ctx.fill();
    if (big) {
      ctx.fillStyle = '#f4e7cd';
      ctx.fillRect(-30, -30, 24, 20);
      ctx.fillStyle = '#ffd76a';
      ctx.fillRect(-24, -24, 6, 6); ctx.fillRect(-14, -24, 6, 6);
      ctx.fillStyle = '#fff6e0';
      ctx.beginPath();
      ctx.moveTo(-2, -58); ctx.quadraticCurveTo(-26 - billow, -36, -3, -12);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    return p;
  }

  function drawCharacter(state) {
    const pl = state.player;
    if (state.mode === 'sail') return;
    const h = groundHeight(pl.x, pl.y);
    const p = project(state, pl.x, pl.y, Math.max(0, h));
    const z = state.zoom;
    const step = pl.moving ? Math.abs(Math.sin(state.time * 11)) * 4 : 0;
    shadow(p, 13 * z);
    ctx.save();
    ctx.translate(p.x, p.y - step * z);
    ctx.scale(z * (pl.face < 0 ? -1 : 1), z);
    // Legs, coat, satchel, head, post cap.
    ctx.fillStyle = '#3c4a63';
    const legSwing = pl.moving ? Math.sin(state.time * 11) * 6 : 0;
    ctx.fillRect(-7 + legSwing * 0.4, -14, 5.5, 14);
    ctx.fillRect(2 - legSwing * 0.4, -14, 5.5, 14);
    ctx.fillStyle = '#d95436';
    ctx.beginPath();
    ctx.moveTo(-10, -14); ctx.lineTo(-8, -38); ctx.lineTo(8, -38); ctx.lineTo(10, -14);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f2c14e';
    ctx.fillRect(-8, -26, 16, 4);
    ctx.fillStyle = '#8a6844';
    ctx.fillRect(6, -30, 11, 13);
    ctx.fillStyle = '#fff6e0';
    ctx.fillRect(8, -27, 7, 5);
    ctx.fillStyle = '#f2c49b';
    ctx.beginPath(); ctx.arc(0, -46, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#274b73';
    ctx.beginPath(); ctx.arc(0, -50, 9.5, Math.PI, 0); ctx.fill();
    ctx.fillRect(2, -52, 13, 3.4);
    ctx.fillStyle = '#ffd76a';
    ctx.beginPath(); ctx.arc(0, -56, 3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawGear(state, gear) {
    if (state.gearsTaken.has(gear.id)) return;
    const h = groundHeight(gear.x, gear.y);
    const p = project(state, gear.x, gear.y, Math.max(0, h));
    const z = state.zoom;
    const bob = Math.sin(state.time * 3 + gear.x) * 3;
    ctx.save();
    ctx.translate(p.x, p.y - 16 * z + bob);
    ctx.rotate(state.time * 1.4);
    ctx.fillStyle = '#d9a441';
    for (let i = 0; i < 8; i++) {
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-3.4 * z, -15 * z, 6.8 * z, 7 * z);
    }
    ctx.beginPath(); ctx.arc(0, 0, 11 * z, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8a6420';
    ctx.beginPath(); ctx.arc(0, 0, 4.6 * z, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    label(p, '⚙ Brass gear', -52 * z);
  }

  function drawMist(state, light) {
    const density = 1 - light.sun * 0.55;
    for (let i = 0; i < 26; i++) {
      const wx = ((i * 613 + state.time * 14) % (WORLD.w + 600)) - 300;
      const wy = (i * 389) % WORLD.h;
      const p = project(state, wx, wy, 26);
      if (p.x < -320 || p.x > W + 320 || p.y < -160 || p.y > H + 160) continue;
      const r = (120 + (i % 5) * 46) * state.zoom;
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      g.addColorStop(0, `rgba(235,244,248,${0.16 * density})`);
      g.addColorStop(1, 'rgba(235,244,248,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.34, 0, 0, Math.PI * 2); ctx.fill();
    }
  }

  function panel(x, y, w, h, alpha = 0.78) {
    ctx.fillStyle = `rgba(9,32,46,${alpha})`;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.fill();
    ctx.strokeStyle = 'rgba(255,238,196,0.35)';
    ctx.lineWidth = 1.4; ctx.stroke();
  }

  function drawMinimap(state) {
    const { size, gap } = hudLayout();
    const x = W - size - gap, y = gap;
    panel(x, y, size, size + 10, 0.92);
    ctx.fillStyle = '#ffeec4';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(size < 175 ? 'CHART' : 'MAIL ROUTE', x + 12, y + 16);
    const mx = x + 10, my = y + 28, ms = size - 20;
    const sea = ctx.createLinearGradient(0, my, 0, my + ms);
    sea.addColorStop(0, '#2a7fa5'); sea.addColorStop(1, '#155e83');
    ctx.fillStyle = sea;
    ctx.beginPath(); ctx.roundRect(mx, my, ms, ms - 8, 8); ctx.fill();
    const px = wx => mx + (wx / WORLD.w) * ms;
    const py = wy => my + (wy / WORLD.h) * (ms - 8);
    for (const { island, tile } of terrain) {
      const w = tile.width * ms / WORLD.w;
      const h = tile.height * (ms - 8) / (0.62 * WORLD.h);
      ctx.drawImage(tile, px(island.cx) - w / 2, py(island.cy) - h / 2, w, h);
    }
    // Route
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = state.bellsLit >= 3 ? '#ffd76a' : 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    MAIL_ROUTE.forEach((pt, i) => {
      if (i === 0) ctx.moveTo(px(pt.x), py(pt.y)); else ctx.lineTo(px(pt.x), py(pt.y));
    });
    ctx.stroke();
    ctx.restore();
    for (const tower of TOWERS) {
      const lit = state.towersLit.has(tower.id);
      ctx.fillStyle = lit ? '#ffd76a' : '#e4572e';
      ctx.beginPath(); ctx.arc(px(tower.x), py(tower.y), lit ? 5 : 4.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '700 9px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('♪', px(tower.x), py(tower.y) + 0.5);
    }
    for (const gear of GEARS) {
      if (state.gearsTaken.has(gear.id)) continue;
      ctx.fillStyle = '#ffe9a8';
      ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('⚙', px(gear.x), py(gear.y));
    }
    for (const dock of DOCKS) {
      ctx.fillStyle = '#f8e6ba';
      ctx.fillRect(px(dock.x) - 2, py(dock.y) - 2, 4, 4);
    }
    if (state.target) {
      ctx.strokeStyle = '#ffdc69';
      ctx.lineWidth = 2.3;
      ctx.beginPath();
      ctx.arc(px(state.target.x), py(state.target.y), 9 + Math.sin(state.time * 3), 0, Math.PI * 2);
      ctx.stroke();
    }
    const focus = state.mode === 'sail' ? state.boat : state.player;
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#d95436'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(px(focus.x), py(focus.y), 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    if (state.ship.active) {
      ctx.fillStyle = '#ffd76a';
      ctx.font = '13px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('▲', px(state.ship.x), py(state.ship.y));
    }
    ctx.fillStyle = '#ffeec4';
    ctx.font = '700 11px system-ui, sans-serif'; ctx.textAlign = 'right';
    ctx.fillText('N ↑', x + size - 10, y + 16);
  }

  function hudLayout() {
    const small = W < 640 || H < 500;
    const gap = small ? 9 : 16;
    const size = small ? clamp(W * 0.31, 104, 144) : 196;
    const width = Math.min(342, W - size - gap * 3);
    return { small, gap, size, width };
  }

  function message(text, bottom, highlight) {
    const { small, gap } = hudLayout();
    ctx.font = '700 ' + (small ? 13 : 16) + 'px system-ui, sans-serif';
    const w = Math.min(W - gap * 2, ctx.measureText(text).width + 36);
    panel((W - w) / 2, bottom - 38, w, 38, 0.91);
    ctx.fillStyle = highlight ? '#ffd76a' : '#fff6e0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, W / 2, bottom - 19, w - 18);
  }

  function drawHud(state) {
    const { small, gap, width } = hudLayout();
    const left = gap + 14;
    const height = small ? 123 : 117;
    panel(gap, gap, width, height, 0.92);
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffda81';
    ctx.font = '800 ' + (small ? 15 : 18) + 'px Georgia, serif';
    ctx.fillText('Fogbell Post Road', left, gap + 22, width - 58);
    ctx.fillStyle = '#fef8e7';
    ctx.font = '600 ' + (small ? 13 : 15) + 'px system-ui, sans-serif';
    wrapText(state.questText, left, gap + 48, width - 28, small ? 16 : 20, 3);
    ctx.fillStyle = '#9fdcd9';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillText(`Bells  ${state.bellsLit}/3     Gears  ${state.gears}     Letters  ${state.letters.size}/${LETTERS.length}`,
      left, gap + height - 18, width - 28);

    if (!small && !state.signaled) {
      panel(gap, gap + height + 6, width, 34, 0.86);
      ctx.fillStyle = '#ffda81';
      const mail = state.letters.size === LETTERS.length ? 'All mail safe' :
        state.mailGuide ? 'L  •  Bell route' : 'L  •  Track letters';
      const wind = state.gust ? 'TAILWIND!' : state.recharge ?
        'Wind in ' + Math.ceil(state.recharge) + 's' : 'Space  •  Tailwind';
      ctx.fillText(mail + '     /     ' + (state.mode === 'sail' ? wind :
        'Each letter: −1s cooldown'), left, gap + height + 23, width - 28);
    }
    // The brass compass always points at the gold ring on the chart.
    if (state.target) {
      const focus = state.mode === 'sail' ? state.boat : state.player;
      const dx = state.target.x - focus.x, dy = state.target.y - focus.y;
      ctx.save();
      ctx.translate(gap + width - 23, gap + 22);
      ctx.rotate(Math.atan2(dy * 0.62, dx));
      ctx.strokeStyle = '#996f39'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#ffd76a';
      ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-6, 6); ctx.lineTo(-3, 0);
      ctx.lineTo(-6, -6); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    drawMinimap(state);
    const bottom = H - gap;
    if (!state.signaled) {
      const move = state.mode === 'sail' ? 'sail' : 'walk';
      const controls = small ? 'WASD ' + move + '   ·   E act   ·   Shift boost   ·   M mute'
        : 'WASD / arrows to ' + move + '     ·     E or click to interact     ·     Shift to speed up     ·     M to mute';
      ctx.font = '600 ' + (small ? 12 : 13) + 'px system-ui, sans-serif';
      const w = Math.min(W - gap * 2, ctx.measureText(controls).width + 34);
      panel((W - w) / 2, bottom - 36, w, 36, 0.84);
      ctx.fillStyle = '#e8f4f8';
      ctx.textAlign = 'center';
      ctx.fillText(controls, W / 2, bottom - 18, w - 22);
    }
    if (state.prompt) message(state.prompt, bottom - 44, true);
    if (state.toast && state.time < state.toast.until) {
      message(state.toast.text, bottom - (state.prompt ? 90 : 44), false);
    }
  }

  function wrapText(text, x, y, maxW, lineH, maxLines) {
    const words = text.split(' ');
    let line = '', lines = 0;
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxW && line) {
        ctx.fillText(line, x, y + lines * lineH);
        line = word; lines++;
        if (lines >= maxLines) return;
      } else line = test;
    }
    if (line && lines < maxLines) ctx.fillText(line, x, y + lines * lineH);
  }

  function drawTitle(state) {
    const won = state.screen === 'win';
    const w = Math.min(W - 28, 510);
    const y = won ? Math.min(H / 2, 145) : H / 2;
    ctx.fillStyle = 'rgba(8,26,40,0.3)';
    ctx.fillRect(0, 0, W, H);
    panel((W - w) / 2, y - 127, w, 254, 0.89);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    function line(text, offset, font, color = '#fff6e0') {
      ctx.font = font;
      ctx.fillStyle = color;
      ctx.fillText(text, W / 2, y + offset, w - 36);
    }
    line(won ? 'GULL HARBOR   /   3 OF 3 BELLS' : 'GULL HARBOR   /   NORTH SEA', -93,
      '700 12px system-ui, sans-serif', '#9fdcd9');
    line(won ? 'The Mail Came Home' : 'Fogbell Post Road', -48, '800 43px Georgia, serif', '#ffda81');
    const body = '500 16px system-ui, sans-serif';
    line(won ? 'The three bells echo across the islands.' : 'A mail ship is lost in the mist.', 0, body);
    const mail = state.letters.size === LETTERS.length
      ? 'Every lost letter delivered. Master postkeeper!'
      : `Lost letters delivered: ${state.letters.size} of ${LETTERS.length}`;
    line(won ? mail : 'Mend three bells and signal the ship home.', 23, body);
    line(won ? 'Voyage time  ' + state.winTime : 'WASD to move   ·   E or click to interact', 58, body, '#9fdcd9');
    line(won ? 'Press R to sail again' : 'Press Enter or click to begin', 96,
      '700 17px system-ui, sans-serif', '#ffda81');
  }

  function draw(state) {
    const light = daylight(state.dayT);
    drawSea(state, light);
    drawTerrain(state, light);
    labels.length = 0;
    drawRouteBuoys(state);
    for (const dock of DOCKS) drawDock(state, dock);
    // Depth-sorted world objects.
    const drawables = [];
    for (const prop of state.props) drawables.push({ y: prop.y, fn: () => drawProp(state, prop, light) });
    for (const lm of LANDMARKS) drawables.push({ y: lm.y, fn: () => drawLandmark(state, lm, light) });
    for (const tower of TOWERS) drawables.push({ y: tower.y, fn: () => drawTower(state, tower, state.towersLit.has(tower.id), light) });
    for (const gear of GEARS) drawables.push({ y: gear.y, fn: () => drawGear(state, gear) });
    drawables.push({ y: state.boat.y, fn: () => drawBoat(state, state.boat) });
    if (state.ship.active) drawables.push({ y: state.ship.y, fn: () => drawBoat(state, state.ship, true) });
    drawables.sort((a, b) => a.y - b.y);
    for (const d of drawables) d.fn();
    drawLetters(state);
    if (state.screen === 'play' && state.target) {
      const a = state.player, b = state.target;
      const distance = Math.hypot(b.x - a.x, b.y - a.y);
      // Dotted bearing fades into the chart, leaving the scenery readable.
      for (let d = 48 + (state.time * 48) % 26; d < Math.min(distance - 32, 270); d += 26) {
        const x = a.x + (b.x - a.x) * d / distance;
        const y = a.y + (b.y - a.y) * d / distance;
        const point = project(state, x, y, Math.max(0, groundHeight(x, y)) + 6);
        ctx.fillStyle = 'rgba(255,225,128,' + (1 - d / 310) + ')';
        ctx.beginPath(); ctx.arc(point.x, point.y, 4, 0, Math.PI * 2); ctx.fill();
      }
    }
    drawCharacter(state);
    drawMist(state, light);
    if (light.sun < 0.35) {
      ctx.fillStyle = `rgba(10,18,44,${(0.35 - light.sun) * 0.55})`;
      ctx.fillRect(0, 0, W, H);
    }
    if (state.screen === 'play') {
      drawLabels(state);
      drawHud(state);
    } else drawTitle(state);
  }

  return { draw, resize, size: () => ({ W, H }) };
}
