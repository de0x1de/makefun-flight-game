// The renderer: a chase view over Skyharbor island drawn with plain canvas 2D —
// a projected terrain grid, glowing course rings, the runway strip, the Kestrel
// drawn from behind, and a lit instrument HUD (compass, airspeed, altimeter,
// artificial horizon, throttle and vertical speed) on every flying screen.
import { COURSE, PLANE, RUNWAY, WORLD } from './config.js';
import { RINGS, groundHeight } from './terrain.js';
import { PHASE_CRASHED, PHASE_LANDED, bearingTo, headingError } from './flight.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const DEG = Math.PI / 180;
const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

function clamp(value, lo, hi) {
  return Math.min(hi, Math.max(lo, value));
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

function colour(r, g, b) {
  return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
}

/** Terrain colour for a height, with a cheap hash so fields and woods vary. */
function terrainColour(h, x, y) {
  const n = Math.sin(x * 0.021 + y * 0.017) * 0.5 + Math.sin(x * 0.004 - y * 0.006) * 0.5;
  if (h <= 1.2) return colour(23 + n * 6, 92 + n * 8, 122 + n * 10);
  if (h < 7) return colour(216, 192, 138);
  if (h > 195) return colour(138 + n * 14, 130 + n * 12, 118 + n * 10);
  if (h > 90) return colour(116 + n * 10, 122 + n * 8, 66 + n * 8);
  return n > 0.25 ? colour(74, 138, 62) : colour(88, 152, 70);
}

export function createRenderer(canvas, random) {
  const ctx = canvas.getContext('2d');
  const clouds = [];
  for (let i = 0; i < 42; i += 1) {
    clouds.push({
      x: (random() - 0.5) * 11000,
      y: (random() - 0.5) * 11000,
      alt: 430 + random() * 260,
      r: 130 + random() * 260,
    });
  }

  let width = 0;
  let height = 0;
  let cam = null;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  /** Build the camera axes for this frame from the flight state. */
  function setCamera(state) {
    const h = state.heading * DEG;
    const p = state.pitch * 0.55 * DEG;
    const roll = -state.bank * 0.5 * DEG;
    const fx = Math.sin(h) * Math.cos(p);
    const fy = Math.cos(h) * Math.cos(p);
    const fz = Math.sin(p);
    let rx = Math.cos(h);
    let ry = -Math.sin(h);
    let rz = 0;
    // U0 = R0 x F
    let ux = ry * fz - rz * fy;
    let uy = rz * fx - rx * fz;
    let uz = rx * fy - ry * fx;
    const cr = Math.cos(roll);
    const sr = Math.sin(roll);
    const r2x = rx * cr + ux * sr;
    const r2y = ry * cr + uy * sr;
    const r2z = rz * cr + uz * sr;
    const u2x = ux * cr - rx * sr;
    const u2y = uy * cr - ry * sr;
    const u2z = uz * cr - rz * sr;
    rx = r2x; ry = r2y; rz = r2z; ux = u2x; uy = u2y; uz = u2z;
    cam = {
      x: state.x - Math.sin(h) * 42,
      y: state.y - Math.cos(h) * 42,
      z: state.alt + 10,
      fx, fy, fz, rx, ry, rz, ux, uy, uz,
      focal: height * 1.02,
      cx: width / 2,
      cy: height / 2,
    };
  }

  /** Project a world point (x, y, z-up) to screen, or null when behind the camera. */
  function project(x, y, z) {
    const dx = x - cam.x;
    const dy = y - cam.y;
    const dz = z - cam.z;
    const f = dx * cam.fx + dy * cam.fy + dz * cam.fz;
    if (f < 9) return null;
    const r = dx * cam.rx + dy * cam.ry + dz * cam.rz;
    const u = dx * cam.ux + dy * cam.uy + dz * cam.uz;
    return { x: cam.cx + (r / f) * cam.focal, y: cam.cy - (u / f) * cam.focal, scale: cam.focal / f, dist: f };
  }

  function drawSky(state) {
    const horizon = project(state.x + cam.fx * 4000, state.y + cam.fy * 4000, cam.z - Math.tan(state.pitch * 0.55 * DEG) * 4000);
    const hy = horizon ? horizon.y : height * 0.42;
    const grad = ctx.createLinearGradient(0, 0, 0, Math.max(hy, 1));
    grad.addColorStop(0, '#2d6db4');
    grad.addColorStop(0.75, '#7db3dd');
    grad.addColorStop(1, '#cfe6f2');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    // A base ground wash under the projected grid, so a low camera never shows
    // sky below the nearest terrain row; the grid paints over all of it.
    ctx.fillStyle = '#47744a';
    ctx.fillRect(0, height * 0.52, width, height * 0.48);
    // The morning sun, low in the north-east.
    const sun = project(cam.x + 3200, cam.y + 3800, cam.z + 900);
    if (sun) {
      const glow = ctx.createRadialGradient(sun.x, sun.y, 4, sun.x, sun.y, 90);
      glow.addColorStop(0, 'rgba(255,244,200,0.95)');
      glow.addColorStop(0.25, 'rgba(255,226,150,0.55)');
      glow.addColorStop(1, 'rgba(255,226,150,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sun.x - 90, sun.y - 90, 180, 180);
    }
    for (const cloud of clouds) {
      const p = project(cloud.x, cloud.y, cloud.alt);
      if (!p || p.dist > WORLD.viewDistance) continue;
      const r = cloud.r * p.scale;
      if (r < 3 || p.x < -r * 2 || p.x > width + r * 2) continue;
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      for (const [ox, oy, orad] of [[0, 0, 1], [-0.7, 0.12, 0.62], [0.7, 0.1, 0.66], [0.1, -0.22, 0.55]]) {
        ctx.beginPath();
        ctx.ellipse(p.x + ox * r, p.y + oy * r * 0.4, r * orad, r * orad * 0.36, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const ROW_DIST = [26, 48, 78, 118, 170, 235, 315, 410, 525, 660, 820, 1010, 1240, 1510, 1830, 2200, 2630, 3130, 3710, 4380, 5150];
  const COL_FRAC = [-1.35, -1.05, -0.8, -0.58, -0.4, -0.24, -0.1, 0, 0.1, 0.24, 0.4, 0.58, 0.8, 1.05, 1.35];

  function drawTerrain(state) {
    const h = state.heading * DEG;
    const fhx = Math.sin(h);
    const fhy = Math.cos(h);
    const rhx = Math.cos(h);
    const rhy = -Math.sin(h);
    const grid = [];
    for (let ri = 0; ri < ROW_DIST.length; ri += 1) {
      const d = ROW_DIST[ri];
      const row = [];
      for (let ci = 0; ci < COL_FRAC.length; ci += 1) {
        const lat = COL_FRAC[ci] * (d * 0.92 + 260);
        const wx = cam.x + fhx * d + rhx * lat;
        const wy = cam.y + fhy * d + rhy * lat;
        const wz = groundHeight(wx, wy);
        row.push({ wx, wy, wz, p: project(wx, wy, wz) });
      }
      grid.push(row);
    }
    // Far rows first, so nearer ground paints over them.
    for (let ri = ROW_DIST.length - 2; ri >= 0; ri -= 1) {
      for (let ci = 0; ci < COL_FRAC.length - 1; ci += 1) {
        const a = grid[ri][ci];
        const b = grid[ri][ci + 1];
        const c = grid[ri + 1][ci + 1];
        const d = grid[ri + 1][ci];
        if (!a.p || !b.p || !c.p || !d.p) continue;
        const midH = (a.wz + b.wz + c.wz + d.wz) / 4;
        const midX = (a.wx + c.wx) / 2;
        const midY = (a.wy + c.wy) / 2;
        let base = terrainColour(midH, midX, midY);
        const fog = clamp((ROW_DIST[ri] - 500) / (WORLD.viewDistance - 500), 0, 0.72);
        if (fog > 0) {
          const m = base.match(/\d+/g).map(Number);
          base = colour(mix(m[0], 207, fog), mix(m[1], 230, fog), mix(m[2], 242, fog));
        }
        ctx.fillStyle = base;
        ctx.beginPath();
        ctx.moveTo(a.p.x, a.p.y);
        ctx.lineTo(b.p.x, b.p.y);
        ctx.lineTo(c.p.x, c.p.y);
        ctx.lineTo(d.p.x, d.p.y);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  function drawRunway() {
    const z = RUNWAY.elevation + 0.4;
    // The strip is drawn in segments: when the aircraft is on or near the
    // runway, the far end is ahead while the near end is behind the camera,
    // and one null corner must not take the whole strip with it.
    const SEGMENTS = 8;
    const segLen = (RUNWAY.northY - RUNWAY.southY) / SEGMENTS;
    ctx.fillStyle = '#3c4147';
    for (let i = 0; i < SEGMENTS; i += 1) {
      const y0 = RUNWAY.southY + i * segLen;
      const y1 = y0 + segLen;
      const corners = [
        project(RUNWAY.centreX - RUNWAY.halfWidth, y0, z),
        project(RUNWAY.centreX + RUNWAY.halfWidth, y0, z),
        project(RUNWAY.centreX + RUNWAY.halfWidth, y1, z),
        project(RUNWAY.centreX - RUNWAY.halfWidth, y1, z),
      ];
      if (corners.some((p) => !p)) continue;
      ctx.beginPath();
      corners.forEach((p, j) => (j === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.fill();
    }
    const near = project(RUNWAY.centreX, RUNWAY.southY + 200, z);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = Math.max(1, (near ? near.scale : 0.2) * 1.6);
    // Threshold bars and the centreline dashes.
    for (let i = 0; i <= 10; i += 1) {
      const y0 = RUNWAY.southY + i * 88;
      const a = project(RUNWAY.centreX - 3.2, y0, z);
      const b = project(RUNWAY.centreX + 3.2, y0 + 44, z);
      if (!a || !b) continue;
      ctx.strokeStyle = i === 0 ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.65)';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    // Edge lights, lit amber.
    ctx.fillStyle = '#ffb347';
    for (let i = 0; i <= 8; i += 1) {
      const y = RUNWAY.southY + i * 120;
      for (const side of [-1, 1]) {
        const p = project(RUNWAY.centreX + side * (RUNWAY.halfWidth + 5), y, z + 1);
        if (!p) continue;
        ctx.beginPath();
        ctx.arc(p.x, p.y, clamp(p.scale * 2.2, 1, 4), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawRings(state) {
    for (let i = RINGS.length - 1; i >= 0; i -= 1) {
      const ring = RINGS[i];
      const p = project(ring.x, ring.y, ring.alt);
      if (!p || p.dist > WORLD.viewDistance) continue;
      const r = COURSE.ringRadius * p.scale;
      if (r < 2) continue;
      let stroke;
      let lineWidth;
      let glow = 0;
      if (i < state.ringIndex) {
        stroke = 'rgba(90,220,130,0.4)';
        lineWidth = Math.max(1, r * 0.05);
      } else if (i === state.ringIndex) {
        stroke = '#ffd34d';
        lineWidth = Math.max(2, r * 0.1);
        glow = 18;
      } else if (i === state.ringIndex + 1) {
        stroke = 'rgba(140,220,255,0.85)';
        lineWidth = Math.max(1.5, r * 0.07);
      } else {
        stroke = 'rgba(255,255,255,0.4)';
        lineWidth = Math.max(1, r * 0.05);
      }
      ctx.save();
      if (glow) {
        ctx.shadowColor = '#ffbe2e';
        ctx.shadowBlur = glow;
      }
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, r, r * 0.92, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      if (i === state.ringIndex) {
        ctx.fillStyle = '#ffd34d';
        ctx.font = `bold ${clamp(r * 0.34, 11, 30)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(String(i + 1), p.x, p.y - r - 8);
      }
    }
  }

  /** The Kestrel from behind, centred low, rolling with the bank. */
  function drawPlane(state, now) {
    const cx = width / 2;
    const cy = height * 0.68;
    const s = clamp(height / 560, 0.7, 1.25);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-state.bank * 0.55 * DEG);
    ctx.scale(s, s);
    // Wings.
    ctx.fillStyle = '#c33d2e';
    ctx.beginPath();
    ctx.moveTo(-118, 16);
    ctx.lineTo(-14, -2);
    ctx.lineTo(14, -2);
    ctx.lineTo(118, 16);
    ctx.lineTo(112, 30);
    ctx.lineTo(-112, 30);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e8e2d4';
    ctx.fillRect(-118, 12, 236, 5);
    // Fuselage.
    const body = ctx.createLinearGradient(-20, 0, 20, 0);
    body.addColorStop(0, '#b9b0a0');
    body.addColorStop(0.5, '#f4efe2');
    body.addColorStop(1, '#a89f8e');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(0, 6, 21, 44, 0, 0, Math.PI * 2);
    ctx.fill();
    // Tail.
    ctx.fillStyle = '#c33d2e';
    ctx.beginPath();
    ctx.moveTo(-34, -34);
    ctx.lineTo(0, -42);
    ctx.lineTo(34, -34);
    ctx.lineTo(30, -24);
    ctx.lineTo(-30, -24);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-4, -58);
    ctx.lineTo(0, -78);
    ctx.lineTo(5, -58);
    ctx.lineTo(5, -40);
    ctx.lineTo(-4, -40);
    ctx.closePath();
    ctx.fill();
    // Canopy, lit.
    const canopy = ctx.createLinearGradient(0, -18, 0, 14);
    canopy.addColorStop(0, '#bfe6ff');
    canopy.addColorStop(1, '#3a6ea8');
    ctx.fillStyle = canopy;
    ctx.beginPath();
    ctx.ellipse(0, -2, 11.5, 19, 0, 0, Math.PI * 2);
    ctx.fill();
    // Spinning prop, a translucent disc with two blade streaks.
    const spin = now * (14 + state.throttle * 30);
    ctx.strokeStyle = 'rgba(240,240,240,0.5)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(Math.cos(spin) * -26, 44 + Math.sin(spin) * -4);
    ctx.lineTo(Math.cos(spin) * 26, 44 + Math.sin(spin) * 4);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 44, 27, 6, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function panel(x, y, w, h, alpha = 0.55) {
    ctx.fillStyle = `rgba(8,18,30,${alpha})`;
    ctx.strokeStyle = 'rgba(140,200,255,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.stroke();
  }

  function drawCompass(state) {
    const w = 340;
    const x = width / 2 - w / 2;
    const y = 14;
    panel(x, y, w, 40);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x + 6, y + 4, w - 12, 32);
    ctx.clip();
    ctx.fillStyle = '#cfe9ff';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (let heading = 0; heading < 360; heading += 5) {
      const err = headingError(heading, state.heading);
      if (Math.abs(err) > 45) continue;
      const px = width / 2 + err * 3.5;
      if (heading % 45 === 0) {
        ctx.fillText(CARDINALS[Math.round(heading / 45) % 8], px, y + 26);
      } else {
        ctx.fillRect(px - 0.5, y + 26, 1, 6);
      }
    }
    ctx.restore();
    ctx.fillStyle = '#ffd34d';
    ctx.beginPath();
    ctx.moveTo(width / 2 - 6, y + 2);
    ctx.lineTo(width / 2 + 6, y + 2);
    ctx.lineTo(width / 2, y + 10);
    ctx.closePath();
    ctx.fill();
  }

  function drawDial(cx, cy, r, value, max, label, unit, digital, danger) {
    panel(cx - r - 8, cy - r - 24, r * 2 + 16, r * 2 + 50);
    ctx.strokeStyle = danger ? '#ff5d4d' : '#9fd8ff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI * 0.75, Math.PI * 0.75 + Math.PI * 1.5 * clamp(value / max, 0, 1));
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI * 0.75 + Math.PI * 1.5 * clamp(value / max, 0, 1), Math.PI * 2.25);
    ctx.stroke();
    const a = Math.PI * 0.75 + Math.PI * 1.5 * clamp(value / max, 0, 1);
    ctx.strokeStyle = '#ffd34d';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6));
    ctx.stroke();
    ctx.fillStyle = '#eaf6ff';
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(digital, cx, cy + r + 24);
    ctx.fillStyle = '#8fb8d8';
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillText(`${label} ${unit}`, cx, cy - r - 10);
  }

  function drawHorizonGauge(state) {
    const x = 18;
    const y = height - 148;
    panel(x, y, 128, 128);
    const cx = x + 64;
    const cy = y + 64;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 52, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(state.bank * DEG);
    ctx.translate(0, clamp(state.pitch * 1.6, -34, 34));
    ctx.fillStyle = '#3f7fbf';
    ctx.fillRect(-70, -70, 140, 70);
    ctx.fillStyle = '#8a6a42';
    ctx.fillRect(-70, 0, 140, 70);
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-70, 0);
    ctx.lineTo(70, 0);
    ctx.stroke();
    for (const off of [-20, 20]) {
      ctx.beginPath();
      ctx.moveTo(-14, off);
      ctx.lineTo(14, off);
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = '#ffd34d';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 26, cy);
    ctx.lineTo(cx - 8, cy);
    ctx.moveTo(cx + 8, cy);
    ctx.lineTo(cx + 26, cy);
    ctx.stroke();
    ctx.fillStyle = '#8fb8d8';
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ATTITUDE', cx, y + 122);
  }

  function drawTargetInfo(state) {
    const x = width - 268;
    const y = height - 148;
    panel(x, y, 250, 128);
    ctx.textAlign = 'left';
    let target;
    let dist;
    let bearing;
    if (state.ringIndex < RINGS.length) {
      target = RINGS[state.ringIndex];
      dist = Math.hypot(target.x - state.x, target.y - state.y, target.alt - state.alt);
      bearing = bearingTo(state.x, state.y, target.x, target.y);
      ctx.fillStyle = '#ffd34d';
      ctx.font = 'bold 19px system-ui, sans-serif';
      ctx.fillText(`RING ${state.ringIndex + 1} / ${RINGS.length}`, x + 16, y + 30);
    } else {
      target = { x: RUNWAY.centreX, y: (RUNWAY.southY + RUNWAY.northY) / 2, alt: RUNWAY.elevation };
      dist = Math.hypot(target.x - state.x, target.y - state.y);
      bearing = bearingTo(state.x, state.y, RUNWAY.centreX, RUNWAY.southY);
      ctx.fillStyle = '#7dff9a';
      ctx.font = 'bold 19px system-ui, sans-serif';
      ctx.fillText('LAND · RWY 36', x + 16, y + 30);
    }
    ctx.fillStyle = '#eaf6ff';
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText(`DIST ${Math.round(dist)} m`, x + 16, y + 56);
    ctx.fillText(`BRG ${String(Math.round(bearing)).padStart(3, '0')}°`, x + 16, y + 78);
    // Throttle bar.
    ctx.fillStyle = '#8fb8d8';
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillText('THROTTLE', x + 130, y + 56);
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.strokeRect(x + 130, y + 64, 100, 10);
    ctx.fillStyle = '#ffb347';
    ctx.fillRect(x + 131, y + 65, 98 * state.throttle, 8);
    // Vertical speed.
    ctx.fillStyle = '#eaf6ff';
    ctx.font = '15px system-ui, sans-serif';
    const vs = state.vspeed >= 0 ? `+${state.vspeed.toFixed(1)}` : state.vspeed.toFixed(1);
    ctx.fillText(`V/S ${vs} m/s`, x + 16, y + 104);
    ctx.fillText(`HDG ${String(Math.round(state.heading)).padStart(3, '0')}°`, x + 130, y + 104);
  }

  function drawHud(state, screen, best, now) {
    drawCompass(state);
    // Score block, top-left.
    panel(14, 14, 196, 84);
    ctx.fillStyle = '#eaf6ff';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`SCORE ${state.score.toLocaleString('en-US')}`, 26, 42);
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillStyle = '#9fd8ff';
    ctx.fillText(`RINGS ${state.ringsPassed}/${RINGS.length}   TIME ${state.elapsed.toFixed(0)}s`, 26, 66);
    ctx.fillStyle = '#8fb8d8';
    ctx.fillText(`BEST ${Math.max(best, state.score).toLocaleString('en-US')}`, 26, 88);
    // Dials: airspeed left, altitude right. Speeds shown in knots, altitude in metres.
    const knots = state.speed * 1.944;
    drawDial(84, 196, 46, knots, 170, 'AIRSPEED', 'KT', `${Math.round(knots)}`, state.stalled);
    drawDial(width - 84, 196, 46, state.alt, 500, 'ALTITUDE', 'M', `${Math.round(state.alt)}`, state.alt < 40);
    drawHorizonGauge(state);
    drawTargetInfo(state);
    // Reticle.
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(width / 2 - 14, height / 2);
    ctx.lineTo(width / 2 - 4, height / 2);
    ctx.moveTo(width / 2 + 4, height / 2);
    ctx.lineTo(width / 2 + 14, height / 2);
    ctx.stroke();
    // Target direction arrow when the target is off the nose.
    if (state.ringIndex < RINGS.length) {
      const ring = RINGS[state.ringIndex];
      const err = headingError(bearingTo(state.x, state.y, ring.x, ring.y), state.heading);
      if (Math.abs(err) > 12) {
        ctx.fillStyle = '#ffd34d';
        ctx.font = 'bold 22px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(err > 0 ? '▶' : '◀', width / 2 + clamp(err, -60, 60) * 4, height / 2 - 44);
      }
    }
    if (state.stalled && Math.floor(now * 3) % 2 === 0) {
      ctx.fillStyle = '#ff5d4d';
      ctx.font = 'bold 30px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('STALL', width / 2, height * 0.3);
    }
    if (state.ringFlash > 0) {
      ctx.fillStyle = '#ffd34d';
      ctx.font = 'bold 34px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`RING! +${COURSE.ringPoints + state.lastRingBonus}`, width / 2, height * 0.24);
    } else if (state.message && screen === SCREEN_PLAY) {
      ctx.fillStyle = 'rgba(234,246,255,0.92)';
      ctx.font = 'bold 19px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(state.message, width / 2, height * 0.24);
    }
  }

  function overlayPanel(title, lines, accent) {
    const w = Math.min(620, width - 60);
    const h = 118 + lines.length * 27;
    const x = width / 2 - w / 2;
    const y = height / 2 - h / 2 - 30;
    panel(x, y, w, h, 0.78);
    ctx.fillStyle = accent;
    ctx.font = 'bold 40px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, width / 2, y + 56);
    ctx.fillStyle = '#eaf6ff';
    ctx.font = '17px system-ui, sans-serif';
    lines.forEach((line, i) => ctx.fillText(line, width / 2, y + 96 + i * 27));
  }

  function draw(state, screen, best, now) {
    if (width !== canvas.clientWidth || height !== canvas.clientHeight) resize();
    setCamera(state);
    drawSky(state);
    drawTerrain(state);
    drawRunway();
    drawRings(state);
    drawPlane(state, now);
    drawHud(state, screen, best, now);
    if (screen === SCREEN_TITLE) {
      overlayPanel('SKYHARBOR CIRCUIT', [
        'Fly the Kestrel K-2 through all ten rings around the island,',
        'then land back on Skyharbor Field\u2019s runway.',
        'Steer: arrows / WASD or mouse · Throttle: Shift / Ctrl (or E / Q)',
        'Pitch with care — slow flight stalls. Land slow, straight and gentle.',
        'Press Enter or click to take off',
      ], '#ffd34d');
    } else if (screen === SCREEN_PAUSED) {
      overlayPanel('PAUSED', ['Press P or Enter to keep flying'], '#9fd8ff');
    } else if (screen === SCREEN_OVER) {
      if (state.phase === PHASE_LANDED) {
        overlayPanel('TOUCHDOWN!', [
          `Rings threaded: ${state.ringsPassed} of ${RINGS.length}`,
          `Flight time: ${state.elapsed.toFixed(1)} seconds`,
          `Final score: ${state.score.toLocaleString('en-US')}   Best: ${Math.max(best, state.score).toLocaleString('en-US')}`,
          'Press Enter or click to fly the circuit again',
        ], '#7dff9a');
      } else if (state.phase === PHASE_CRASHED) {
        const where = { water: 'the sea', sand: 'the beach', grass: 'the hills', scrub: 'the high fields', rock: 'the ridge', runway: 'the runway — too fast, crooked or hard' }[state.crashSurface] || 'the ground';
        overlayPanel('CRASHED', [
          `The Kestrel came down in ${where}.`,
          `Rings threaded: ${state.ringsPassed} of ${RINGS.length}`,
          `Score: ${state.score.toLocaleString('en-US')}   Best: ${Math.max(best, state.score).toLocaleString('en-US')}`,
          'Press Enter or click to try again',
        ], '#ff5d4d');
      }
    }
  }

  return { draw };
}
