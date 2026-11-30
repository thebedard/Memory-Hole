// Procedural art for Ward 9. Everything is drawn once into big world canvases at boot,
// so the night loop only blits, then lights.

import { T, W, H, TL, F_HIGH, H_ROADS, V_ROADS } from './map.js';
import { mulberry32, hash2 } from '../core/util.js';

const WORLD_W = W * T;
const WORLD_H = H * T;

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function noiseTex(size, base, vary, rand, opts = {}) {
  const c = canvas(size, size);
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const [r0, g0, b0] = base;
  for (let i = 0; i < size * size; i++) {
    const x = i % size, y = (i / size) | 0;
    let n = (rand() - 0.5) * vary;
    if (opts.blotch) n += (hash2(x >> 3, y >> 3, 7) - 0.5) * opts.blotch + (hash2(x >> 4, y >> 4, 9) - 0.5) * opts.blotch;
    if (opts.stripe) n += Math.sin((opts.stripe.axis ? y : x) / opts.stripe.w * Math.PI) > 0 ? opts.stripe.a : -opts.stripe.a;
    img.data[i * 4] = r0 + n;
    img.data[i * 4 + 1] = g0 + n * (opts.gk ?? 1);
    img.data[i * 4 + 2] = b0 + n * (opts.bk ?? 1);
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  if (opts.speck) {
    for (let i = 0; i < opts.speck.n; i++) {
      g.fillStyle = opts.speck.color(rand);
      g.fillRect(rand() * size, rand() * size, opts.speck.s, opts.speck.s);
    }
  }
  return c;
}

const ROOF_PALETTES = [
  ['#5d6168', '#4b4f56'], // slate
  ['#6e5446', '#5a4338'], // brown
  ['#6b3a35', '#57302b'], // red
  ['#4c5a4e', '#3e4a40'], // green
  ['#3d3f44', '#313337'], // charcoal
  ['#8a7c64', '#746852'], // tan
];

export class WorldArt {
  constructor(map) {
    this.map = map;
    this.rand = mulberry32(4242);
    this.ground = null;
    this.treeSprites = new Map();
  }

  bake() {
    const rand = this.rand;
    this.tex = {
      road: noiseTex(256, [44, 46, 51], 14, rand, { blotch: 10, speck: { n: 900, s: 1, color: (r) => (r() < 0.5 ? 'rgba(120,120,125,0.5)' : 'rgba(10,10,12,0.5)') } }),
      walk: noiseTex(256, [132, 128, 120], 10, rand, { blotch: 8 }),
      grass: noiseTex(256, [58, 74, 44], 18, rand, { blotch: 16, gk: 1.1, bk: 0.6 }),
      park: noiseTex(256, [52, 72, 42], 18, rand, { blotch: 20, gk: 1.1, bk: 0.6, stripe: { w: 32, a: 4, axis: 0 } }),
      alley: noiseTex(256, [86, 82, 76], 14, rand, { blotch: 14 }),
      plaza: noiseTex(256, [150, 142, 130], 8, rand, { blotch: 6 }),
      lot: noiseTex(256, [52, 54, 58], 12, rand, { blotch: 10 }),
      drive: noiseTex(256, [118, 114, 106], 10, rand, { blotch: 8 }),
      path: noiseTex(256, [146, 140, 128], 8, rand, { blotch: 6 }),
      water: noiseTex(256, [26, 48, 58], 6, rand, { blotch: 6 }),
      void: noiseTex(256, [18, 24, 20], 8, rand, { blotch: 8 }),
      hedge: noiseTex(256, [34, 58, 34], 20, rand, { blotch: 20, gk: 1.2, bk: 0.5 }),
    };
    this.ground = canvas(WORLD_W, WORLD_H);
    const g = this.ground.getContext('2d');
    this.drawTiles(g);
    this.drawRoadMarkings(g);
    this.drawPuddles(g);
    this.drawBuildingShadows(g);
    this.drawCars(g);
    this.drawRoofs(g);
    this.drawProps(g);
    this.drawTreeShadows(g);
  }

  pattern(g, name) {
    return g.createPattern(this.tex[name], 'repeat');
  }

  drawTiles(g) {
    const m = this.map;
    const pats = {};
    for (const k of Object.keys(this.tex)) pats[k] = this.pattern(g, k);
    const byTile = {
      [TL.VOID]: 'void', [TL.ROAD]: 'road', [TL.WALK]: 'walk', [TL.GRASS]: 'grass', [TL.BLDG]: 'lot',
      [TL.HEDGE]: 'grass', [TL.ALLEY]: 'alley', [TL.PARK]: 'park', [TL.PLAZA]: 'plaza', [TL.FENCE]: 'grass',
      [TL.WATER]: 'water', [TL.LOT]: 'lot', [TL.DRIVE]: 'drive', [TL.CAR]: 'road', [TL.PATH]: 'path', [TL.DUMP]: 'alley',
    };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let t = m.get(x, y);
      if (t === TL.CAR) t = this.underCar(x, y);
      if (t === TL.FENCE) t = this.underFence(x, y);
      if (t === TL.DUMP) t = TL.ALLEY;
      g.fillStyle = pats[byTile[t]];
      g.fillRect(x * T, y * T, T, T);
    }
    // Sidewalk joints and curbs.
    g.strokeStyle = 'rgba(60,56,52,0.55)';
    g.lineWidth = 1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const t = m.get(x, y);
      if (t === TL.WALK || t === TL.PLAZA) {
        g.strokeRect(x * T + 0.5, y * T + 0.5, T - 1, T - 1);
        if (t === TL.PLAZA) {
          g.beginPath();
          g.moveTo(x * T + T / 2, y * T); g.lineTo(x * T + T / 2, y * T + T);
          g.moveTo(x * T, y * T + T / 2); g.lineTo(x * T + T, y * T + T / 2);
          g.stroke();
        }
      }
    }
    // Curbs: bright edge where sidewalk meets road.
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (m.get(x, y) !== TL.WALK) continue;
      const roadish = (tx, ty) => { const t = m.get(tx, ty); return t === TL.ROAD || t === TL.CAR; };
      g.fillStyle = 'rgba(190,186,176,0.9)';
      if (roadish(x, y + 1)) g.fillRect(x * T, y * T + T - 3, T, 3);
      if (roadish(x, y - 1)) g.fillRect(x * T, y * T, T, 3);
      if (roadish(x + 1, y)) g.fillRect(x * T + T - 3, y * T, 3, T);
      if (roadish(x - 1, y)) g.fillRect(x * T, y * T, 3, T);
    }
    // Hedges as clumped bushes.
    const r = mulberry32(77);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (m.get(x, y) !== TL.HEDGE) continue;
      g.fillStyle = 'rgba(10,20,10,0.55)';
      g.fillRect(x * T + 2, y * T + 5, T, T);
      for (let i = 0; i < 7; i++) {
        const cx = x * T + 4 + r() * (T - 8), cy = y * T + 4 + r() * (T - 8), rad = 7 + r() * 6;
        const grad = g.createRadialGradient(cx - 2, cy - 3, 1, cx, cy, rad);
        const k = r();
        grad.addColorStop(0, k < 0.5 ? '#5f8a4a' : '#557f45');
        grad.addColorStop(0.7, '#2f5228');
        grad.addColorStop(1, 'rgba(25,45,22,0)');
        g.fillStyle = grad;
        g.beginPath(); g.arc(cx, cy, rad, 0, Math.PI * 2); g.fill();
      }
    }
    // Fences.
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (m.get(x, y) !== TL.FENCE) continue;
      const onRoad = this.underFence(x, y) === TL.ROAD;
      if (onRoad) {
        // Road-closed barricade.
        g.fillStyle = '#1b1b1d';
        g.fillRect(x * T + 6, y * T + 2, 20, T - 4);
        for (let i = 0; i < 4; i++) {
          g.fillStyle = i % 2 ? '#e8e4da' : '#e0782a';
          g.fillRect(x * T + 8, y * T + 4 + i * 6.5, 16, 6);
        }
      } else {
        const horiz = m.get(x - 1, y) === TL.FENCE || m.get(x + 1, y) === TL.FENCE;
        g.fillStyle = '#6a5340';
        g.strokeStyle = '#3e3024';
        g.lineWidth = 1;
        if (horiz) {
          g.fillRect(x * T, y * T + 12, T, 8);
          for (let i = 0; i < 4; i++) g.strokeRect(x * T + i * 8 + 0.5, y * T + 12.5, 8, 7);
        } else {
          g.fillRect(x * T + 12, y * T, 8, T);
          for (let i = 0; i < 4; i++) g.strokeRect(x * T + 12.5, y * T + i * 8 + 0.5, 7, 8);
        }
      }
    }
    // Pond edge.
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (m.get(x, y) !== TL.WATER) continue;
      g.strokeStyle = 'rgba(180,210,220,0.12)';
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        const cx = x * T + 8 + hash2(x, y, i) * 16, cy = y * T + 8 + hash2(y, x, i) * 16;
        g.ellipse(cx, cy, 6 + i * 2, 2 + i, 0, 0, Math.PI * 2);
        g.stroke();
      }
    }
    // Dark woods edge.
    const grad = g.createLinearGradient(0, 0, 0, 3 * T);
    grad.addColorStop(0, 'rgba(0,0,0,0.6)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, WORLD_W, 3 * T);
  }

  underCar(x, y) {
    const m = this.map;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const t = m.get(x + dx, y + dy);
      if (t !== TL.CAR && t !== TL.FENCE) return t === TL.WALK ? TL.ROAD : t;
    }
    return TL.ROAD;
  }

  underFence(x, y) {
    const m = this.map;
    const isRoadBarrier = H_ROADS.some((r) => y >= r.a && y <= r.b && (x === 3 || x === 92)) || V_ROADS.some((r) => x >= r.a && x <= r.b && (y === 3 || y === 60));
    if (isRoadBarrier) return TL.ROAD;
    const n = [m.get(x, y - 1), m.get(x, y + 1), m.get(x - 1, y), m.get(x + 1, y)];
    if (n.includes(TL.LOT)) return TL.LOT;
    return TL.GRASS;
  }

  drawRoadMarkings(g) {
    // Centre lines.
    g.lineCap = 'butt';
    for (const r of H_ROADS) {
      const wide = r.b - r.a + 1;
      const cy = wide === 4 ? (r.a + 2) * T : (r.a + 1.5) * T;
      this.dashLine(g, 4 * T, cy - 2, 92 * T, cy - 2, '#c9a23a', 2, 0, true);
      this.dashLine(g, 4 * T, cy + 2, 92 * T, cy + 2, '#c9a23a', 2, 0, true);
      if (wide === 4) {
        this.dashLine(g, 4 * T, (r.a + 1) * T, 92 * T, (r.a + 1) * T, '#c8c6be', 2, 14, true);
        this.dashLine(g, 4 * T, (r.a + 3) * T, 92 * T, (r.a + 3) * T, '#c8c6be', 2, 14, true);
      }
    }
    for (const r of V_ROADS) {
      const cx = (r.a + 1.5) * T;
      this.dashLine(g, cx - 2, 4 * T, cx - 2, 60 * T, '#c9a23a', 2, 0, false);
      this.dashLine(g, cx + 2, 4 * T, cx + 2, 60 * T, '#c9a23a', 2, 0, false);
    }
    // Wipe markings inside intersections, then crosswalks.
    for (const hr of H_ROADS) for (const vr of V_ROADS) {
      g.fillStyle = this.pattern(g, 'road');
      g.fillRect(vr.a * T, hr.a * T, (vr.b - vr.a + 1) * T, (hr.b - hr.a + 1) * T);
      g.fillStyle = 'rgba(225,222,212,0.85)';
      // Crosswalk across the vertical road above and below the box.
      for (const yy of [hr.a - 1, hr.b + 1]) {
        for (let i = 0; i < 9; i++) g.fillRect(vr.a * T + 3 + i * 10.4, yy * T + 4, 6, T - 8);
      }
      for (const xx of [vr.a - 1, vr.b + 1]) {
        const n = (hr.b - hr.a + 1) * 3;
        for (let i = 0; i < n; i++) g.fillRect(xx * T + 4, hr.a * T + 3 + i * 10.4, T - 8, 6);
      }
    }
    // Faded parking stripes in lots.
    const m = this.map;
    g.strokeStyle = 'rgba(210,206,196,0.5)';
    g.lineWidth = 2;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (m.get(x, y) === TL.LOT && x % 2 === 0 && m.get(x, y - 1) !== TL.LOT) {
        g.beginPath(); g.moveTo(x * T, y * T + 2); g.lineTo(x * T, y * T + T * 1.6); g.stroke();
      }
    }
    // A stencil on Liberty Ave.
    g.save();
    g.fillStyle = 'rgba(220,216,206,0.55)';
    g.font = '600 15px "Public Sans", sans-serif';
    g.textAlign = 'center';
    g.fillText('HERD ENFORCEMENT ZONE', 28 * T, 31.65 * T);
    g.fillText('SLOW  •  SMILE', 64 * T, 30.4 * T);
    g.restore();
  }

  dashLine(g, x0, y0, x1, y1, color, w, dash, horiz) {
    g.strokeStyle = color;
    g.lineWidth = w;
    g.setLineDash(dash ? [dash, dash] : []);
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    g.setLineDash([]);
  }

  drawPuddles(g) {
    const m = this.map;
    const r = mulberry32(99);
    for (let i = 0; i < 260; i++) {
      const x = 3 * T + r() * (WORLD_W - 6 * T), y = 3 * T + r() * (WORLD_H - 6 * T);
      const t = m.tileAt(x, y);
      if (![TL.ROAD, TL.ALLEY, TL.LOT, TL.WALK, TL.PLAZA].includes(t)) continue;
      const rx = 10 + r() * 30, ry = 5 + r() * 14, rot = r() * Math.PI;
      g.save();
      g.translate(x, y); g.rotate(rot);
      const grad = g.createRadialGradient(0, 0, 1, 0, 0, rx);
      grad.addColorStop(0, 'rgba(14,18,26,0.55)');
      grad.addColorStop(0.75, 'rgba(18,22,30,0.4)');
      grad.addColorStop(1, 'rgba(18,22,30,0)');
      g.fillStyle = grad;
      g.scale(1, ry / rx);
      g.beginPath(); g.arc(0, 0, rx, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    this.puddleSeed = 99;
  }

  drawBuildingShadows(g) {
    // Soft shadows without a blur filter: draw at quarter scale, then scale up smoothly.
    const k = 0.25;
    const c = canvas(Math.ceil(WORLD_W * k), Math.ceil(WORLD_H * k));
    const s = c.getContext('2d');
    s.fillStyle = 'rgba(0,0,0,0.42)';
    for (const b of this.map.buildings) s.fillRect((b.x * T + 6) * k, (b.y * T + 8) * k, b.w * T * k, b.h * T * k);
    g.save();
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(c, 0, 0, WORLD_W, WORLD_H);
    g.restore();
  }

  drawCars(g) {
    for (const c of this.map.cars) drawCar(g, c);
  }

  drawRoofs(g) {
    for (const b of this.map.buildings) {
      const x = b.x * T, y = b.y * T, w = b.w * T, h = b.h * T;
      const r = mulberry32(b.id * 31 + 7);
      if (b.kind === 'house') this.roofPitched(g, x, y, w, h, ROOF_PALETTES[b.roof % ROOF_PALETTES.length], r);
      else if (b.kind === 'shop') this.roofShop(g, b, x, y, w, h, r);
      else if (b.kind === 'hub') this.roofHub(g, b, x, y, w, h, r);
      else if (b.kind === 'library') this.roofLibrary(g, x, y, w, h, r);
      else if (b.kind === 'apartments') this.roofFlat(g, x, y, w, h, r, '#6a6660', true);
      else if (b.kind === 'warehouse') this.roofWarehouse(g, x, y, w, h, r);
      else if (b.kind === 'tower') this.roofTower(g, x, y, w, h);
      else this.roofFlat(g, x, y, w, h, r, '#7d7a72', false);
    }
  }

  roofPitched(g, x, y, w, h, [c1, c2], r) {
    const horiz = w >= h;
    g.fillStyle = '#2a2622';
    g.fillRect(x - 2, y - 2, w + 4, h + 4);
    if (horiz) {
      g.fillStyle = c1; g.fillRect(x, y, w, h / 2);
      g.fillStyle = c2; g.fillRect(x, y + h / 2, w, h / 2);
    } else {
      g.fillStyle = c1; g.fillRect(x, y, w / 2, h);
      g.fillStyle = c2; g.fillRect(x + w / 2, y, w / 2, h);
    }
    // Shingle rows.
    g.strokeStyle = 'rgba(0,0,0,0.18)';
    g.lineWidth = 1;
    if (horiz) {
      for (let yy = y + 5; yy < y + h; yy += 5) { g.beginPath(); g.moveTo(x, yy + 0.5); g.lineTo(x + w, yy + 0.5); g.stroke(); }
    } else {
      for (let xx = x + 5; xx < x + w; xx += 5) { g.beginPath(); g.moveTo(xx + 0.5, y); g.lineTo(xx + 0.5, y + h); g.stroke(); }
    }
    // Hip ends.
    g.fillStyle = 'rgba(0,0,0,0.12)';
    if (horiz) {
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + h / 2, y + h / 2); g.lineTo(x, y + h); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.05)';
      g.beginPath(); g.moveTo(x + w, y); g.lineTo(x + w - h / 2, y + h / 2); g.lineTo(x + w, y + h); g.fill();
    } else {
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + w / 2, y + w / 2); g.lineTo(x + w, y); g.fill();
    }
    // Ridge.
    g.strokeStyle = 'rgba(255,255,255,0.18)';
    g.lineWidth = 2;
    g.beginPath();
    if (horiz) { g.moveTo(x + h / 2, y + h / 2); g.lineTo(x + w - h / 2, y + h / 2); }
    else { g.moveTo(x + w / 2, y + w / 2); g.lineTo(x + w / 2, y + h - w / 2); }
    g.stroke();
    // Chimney, vents, a satellite dish.
    const cx = x + 8 + r() * (w - 24), cy = y + 6 + r() * (h - 20);
    g.fillStyle = '#4a3a33'; g.fillRect(cx, cy, 10, 10);
    g.fillStyle = '#1e1a18'; g.fillRect(cx + 2, cy + 2, 6, 6);
    if (r() < 0.5) {
      const dx = x + 6 + r() * (w - 16), dy = y + 6 + r() * (h - 16);
      g.fillStyle = '#c9c6bd'; g.beginPath(); g.arc(dx, dy, 4.5, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#8e8b84'; g.beginPath(); g.arc(dx + 1, dy + 1, 2, 0, Math.PI * 2); g.fill();
    }
  }

  roofFlat(g, x, y, w, h, r, color, ac) {
    g.fillStyle = '#2c2a27';
    g.fillRect(x - 2, y - 2, w + 4, h + 4);
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(255,255,255,0.06)';
    g.fillRect(x + 4, y + 4, w - 8, h - 8);
    g.strokeStyle = 'rgba(0,0,0,0.25)';
    g.strokeRect(x + 4.5, y + 4.5, w - 9, h - 9);
    // Membrane seams.
    g.strokeStyle = 'rgba(0,0,0,0.1)';
    for (let yy = y + 16; yy < y + h - 6; yy += 16) { g.beginPath(); g.moveTo(x + 5, yy); g.lineTo(x + w - 5, yy); g.stroke(); }
    if (ac) {
      const n = 2 + Math.floor(r() * 3);
      for (let i = 0; i < n; i++) this.acUnit(g, x + 10 + r() * (w - 36), y + 10 + r() * (h - 36));
    }
  }

  acUnit(g, x, y) {
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x + 3, y + 4, 22, 18);
    g.fillStyle = '#a7a59e'; g.fillRect(x, y, 22, 18);
    g.fillStyle = '#7c7a74'; g.beginPath(); g.arc(x + 11, y + 9, 7, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#55534e';
    for (let a = 0; a < 4; a++) { g.beginPath(); g.moveTo(x + 11, y + 9); g.lineTo(x + 11 + Math.cos(a * 1.57) * 6, y + 9 + Math.sin(a * 1.57) * 6); g.stroke(); }
  }

  roofShop(g, b, x, y, w, h, r) {
    this.roofFlat(g, x, y, w, h, r, '#5f5d58', true);
    // Storefront strip on the street side with sign lettering.
    const front = b.facing === 'S' ? y + h - 12 : y;
    const awn = b.open ? '#e9e2c9' : '#2f2d2a';
    g.fillStyle = awn;
    g.fillRect(x, front, w, 12);
    g.fillStyle = b.open ? 'rgba(255,250,230,0.95)' : 'rgba(255,255,255,0.08)';
    for (let xx = x + 4; xx < x + w - 8; xx += 14) g.fillRect(xx, b.facing === 'S' ? y + h - 4 : y + 1, 10, 3);
    g.save();
    g.font = '700 9px "Public Sans", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = b.signColor || '#e8e2d0';
    g.fillText(b.sign.slice(0, Math.floor(w / 5.6)), x + w / 2, front + 6);
    g.restore();
  }

  roofHub(g, b, x, y, w, h, r) {
    this.roofFlat(g, x, y, w, h, r, '#55585e', false);
    // The Department's eye, painted on the roof for the drones.
    const cx = x + w / 2 + 20, cy = y + h / 2 - 6;
    g.strokeStyle = 'rgba(230,230,220,0.75)';
    g.lineWidth = 3;
    g.beginPath(); g.arc(cx, cy, 34, 0, Math.PI * 2); g.stroke();
    g.beginPath();
    g.moveTo(cx - 24, cy); g.quadraticCurveTo(cx, cy - 18, cx + 24, cy); g.quadraticCurveTo(cx, cy + 18, cx - 24, cy); g.stroke();
    g.fillStyle = 'rgba(230,230,220,0.75)';
    g.beginPath(); g.arc(cx, cy, 7, 0, Math.PI * 2); g.fill();
    g.font = '800 13px "Public Sans", sans-serif';
    g.textAlign = 'center';
    g.fillText('D P A', cx, cy + 54);
    // Antennas.
    g.strokeStyle = '#2a2a2a'; g.lineWidth = 2;
    for (const [ax, ay] of [[x + 18, y + 18], [x + 40, y + 14]]) {
      g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax + 10, ay - 4); g.stroke();
      g.fillStyle = '#ff4040'; g.fillRect(ax + 9, ay - 6, 3, 3);
    }
    this.acUnit(g, x + 14, y + h - 40);
    // Front strip.
    g.fillStyle = '#1d2c44';
    g.fillRect(x, y + h - 12, w, 12);
    g.font = '700 9px "Public Sans", sans-serif';
    g.fillStyle = '#dfe6f2';
    g.fillText('COMMUNITY SAFETY HUB  •  DEPT. OF PUBLIC AFFAIRS', x + w / 2, y + h - 3.5);
  }

  roofLibrary(g, x, y, w, h, r) {
    this.roofFlat(g, x, y, w, h, r, '#6d6157', false);
    // Skylights.
    for (let i = 0; i < 3; i++) {
      const sx = x + 30 + i * 70, sy = y + 60;
      g.fillStyle = '#1f2a33'; g.fillRect(sx, sy, 40, 60);
      g.strokeStyle = '#a9b7c0'; g.strokeRect(sx + 0.5, sy + 0.5, 40, 60);
      g.beginPath(); g.moveTo(sx + 20, sy); g.lineTo(sx + 20, sy + 60); g.stroke();
    }
    g.fillStyle = '#e4dccb';
    g.fillRect(x, y, 12, h);
    g.save();
    g.translate(x + 6, y + h / 2);
    g.rotate(-Math.PI / 2);
    g.font = '700 9px "Merriweather", serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#3a342b';
    g.fillText('WARD 9 PUBLIC LIBRARY  •  EST. 1931', 0, 0);
    g.restore();
  }

  roofWarehouse(g, x, y, w, h, r) {
    g.fillStyle = '#2b2a28'; g.fillRect(x - 2, y - 2, w + 4, h + 4);
    g.fillStyle = '#6f6a62'; g.fillRect(x, y, w, h);
    g.strokeStyle = 'rgba(0,0,0,0.25)';
    for (let xx = x + 4; xx < x + w; xx += 6) { g.beginPath(); g.moveTo(xx, y); g.lineTo(xx, y + h); g.stroke(); }
    for (let i = 0; i < 9; i++) {
      g.fillStyle = `rgba(${120 + r() * 40},${60 + r() * 20},30,0.35)`;
      g.beginPath(); g.ellipse(x + r() * w, y + r() * h, 10 + r() * 20, 6 + r() * 12, r() * 3, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = '#141414'; g.fillRect(x + w - 70, y + 30, 26, 26);
    g.strokeStyle = '#999'; g.strokeRect(x + w - 70.5, y + 29.5, 27, 27);
    g.save();
    g.font = '800 11px "Merriweather", serif';
    g.fillStyle = 'rgba(230,225,210,0.4)';
    g.textAlign = 'center';
    g.fillText('BRANDT & SONS PRINTING', x + w / 2 - 20, y + h - 20);
    g.restore();
  }

  roofTower(g, x, y, w, h) {
    const cx = x + w / 2, cy = y + h / 2;
    g.fillStyle = 'rgba(0,0,0,0.4)'; g.beginPath(); g.arc(cx + 5, cy + 6, w / 2 + 4, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#868b92'; g.beginPath(); g.arc(cx, cy, w / 2 + 2, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#5c6168'; g.beginPath(); g.arc(cx, cy, w / 2 - 6, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#c6ccd3'; g.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      g.beginPath(); g.moveTo(cx + Math.cos(a) * (w / 2 - 4), cy + Math.sin(a) * (w / 2 - 4)); g.lineTo(cx + Math.cos(a) * (w / 2 + 6), cy + Math.sin(a) * (w / 2 + 6)); g.stroke();
    }
    g.fillStyle = '#7fd0ff'; g.beginPath(); g.arc(cx, cy, 4, 0, Math.PI * 2); g.fill();
  }

  drawProps(g) {
    for (const p of this.map.props) drawProp(g, p);
  }

  drawTreeShadows(g) {
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.28)';
    for (const t of this.map.trees) {
      if (t.dark) continue;
      g.beginPath(); g.ellipse(t.x + 8, t.y + 10, t.r * 0.9, t.r * 0.75, 0, 0, Math.PI * 2); g.fill();
    }
    g.restore();
  }

  treeSprite(t) {
    const key = `${Math.round(t.r / 4)}_${Math.floor(t.hue * 5)}_${t.dark ? 1 : 0}`;
    if (this.treeSprites.has(key)) return this.treeSprites.get(key);
    const r = Math.round(t.r / 4) * 4;
    const s = r * 2 + 16;
    const c = canvas(s, s);
    const g = c.getContext('2d');
    const rand = mulberry32(key.length * 97 + r * 13 + Math.floor(t.hue * 5) * 7);
    const base = t.dark ? [22, 38, 26] : [[48, 78, 40], [56, 84, 44], [40, 70, 46], [62, 80, 38], [46, 66, 50]][Math.floor(t.hue * 5)];
    const cx = s / 2, cy = s / 2;
    for (let i = 0; i < 16; i++) {
      const a = rand() * Math.PI * 2, d = rand() * r * 0.55;
      const px = cx + Math.cos(a) * d, py = cy + Math.sin(a) * d, pr = r * (0.35 + rand() * 0.3);
      const grad = g.createRadialGradient(px - pr * 0.3, py - pr * 0.35, pr * 0.1, px, py, pr);
      grad.addColorStop(0, `rgb(${base[0] + 34},${base[1] + 40},${base[2] + 20})`);
      grad.addColorStop(0.65, `rgb(${base[0]},${base[1]},${base[2]})`);
      grad.addColorStop(1, `rgba(${base[0] - 18},${base[1] - 24},${base[2] - 14},0.0)`);
      g.fillStyle = grad;
      g.beginPath(); g.arc(px, py, pr, 0, Math.PI * 2); g.fill();
    }
    this.treeSprites.set(key, c);
    return c;
  }
}

export function drawCar(g, c) {
  const horiz = c.w > c.h;
  const len = (horiz ? c.w : c.h) - 6;
  const wid = (horiz ? c.h : c.w) - 8;
  g.save();
  g.translate(c.x, c.y);
  let rot = c.rot;
  if (horiz) rot = c.rot === Math.PI ? Math.PI : 0;
  else rot = c.rot < 0 ? -Math.PI / 2 : Math.PI / 2;
  g.rotate(rot);
  // Shadow.
  g.fillStyle = 'rgba(0,0,0,0.45)';
  roundRect(g, -len / 2 + 3, -wid / 2 + 4, len, wid, 7); g.fill();
  // Body.
  g.fillStyle = c.color;
  roundRect(g, -len / 2, -wid / 2, len, wid, 7); g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 1; g.stroke();
  // Hood/trunk shading.
  g.fillStyle = 'rgba(255,255,255,0.10)';
  roundRect(g, len * 0.12, -wid / 2 + 2, len * 0.36, wid - 4, 5); g.fill();
  // Glass.
  g.fillStyle = '#182029';
  roundRect(g, len * 0.04, -wid / 2 + 2.5, len * 0.12, wid - 5, 3); g.fill();
  roundRect(g, -len * 0.36, -wid / 2 + 3, len * 0.1, wid - 6, 3); g.fill();
  // Roof.
  g.fillStyle = c.kind === 'suv' ? shade(c.color, -12) : shade(c.color, 10);
  roundRect(g, -len * 0.26, -wid / 2 + 3, len * 0.3, wid - 6, 4); g.fill();
  // Lights.
  g.fillStyle = '#f2eee0';
  g.fillRect(len / 2 - 3, -wid / 2 + 2, 2, 4); g.fillRect(len / 2 - 3, wid / 2 - 6, 2, 4);
  g.fillStyle = '#9b1d1d';
  g.fillRect(-len / 2 + 1, -wid / 2 + 2, 2, 4); g.fillRect(-len / 2 + 1, wid / 2 - 6, 2, 4);
  // Mirrors.
  g.fillStyle = shade(c.color, -30);
  g.fillRect(len * 0.08, -wid / 2 - 2, 3, 2); g.fillRect(len * 0.08, wid / 2, 3, 2);
  g.restore();
}

export function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

export function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amt));
  const gg = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt));
  const b = Math.max(0, Math.min(255, (n & 255) + amt));
  return `rgb(${r},${gg},${b})`;
}

export function drawProp(g, p) {
  g.save();
  g.translate(p.x, p.y);
  switch (p.type) {
    case 'bin':
      g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(-5, -4, 13, 13);
      g.fillStyle = '#2f4a37'; g.fillRect(-7, -7, 12, 12);
      g.fillStyle = '#3d6048'; g.fillRect(-7, -7, 12, 4);
      break;
    case 'mailbox':
      g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(-4, -3, 11, 9);
      g.fillStyle = '#26406e'; roundRect(g, -6, -5, 11, 9, 3); g.fill();
      g.fillStyle = '#e8e4d8'; g.fillRect(-3, -2, 5, 1.5);
      break;
    case 'hydrant':
      g.fillStyle = 'rgba(0,0,0,0.4)'; g.beginPath(); g.arc(2, 3, 5, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#b8352c'; g.beginPath(); g.arc(0, 0, 5, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#e0574a'; g.beginPath(); g.arc(-1, -1, 2.4, 0, Math.PI * 2); g.fill();
      break;
    case 'bench':
      g.rotate(p.rot || 0);
      g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(-18, -4, 38, 12);
      g.fillStyle = '#5c4430'; g.fillRect(-20, -7, 40, 12);
      g.strokeStyle = '#3b2b1e'; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(-20, -3 + i * 4); g.lineTo(20, -3 + i * 4); g.stroke(); }
      break;
    case 'dumpster':
      g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(-12, -10, 30, 24);
      g.fillStyle = '#2d5136'; g.fillRect(-15, -13, 30, 24);
      g.fillStyle = '#376442'; g.fillRect(-15, -13, 15, 24);
      g.strokeStyle = '#1d3423'; g.strokeRect(-14.5, -12.5, 29, 23);
      g.fillStyle = '#ddd'; g.font = '700 6px "Public Sans", sans-serif'; g.fillText('RECYCLE', -11, 3);
      break;
    case 'bookdrop':
      g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(-9, -7, 22, 20);
      g.fillStyle = '#304d78'; roundRect(g, -11, -10, 22, 20, 4); g.fill();
      g.fillStyle = '#121a28'; g.fillRect(-7, -6, 14, 3);
      g.fillStyle = '#e6dfc9'; g.font = '700 5px "Public Sans", sans-serif'; g.fillText('BOOK', -6.5, 4); g.fillText('RETURN', -8, 9);
      break;
    case 'lostfound':
      g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(-10, -6, 24, 18);
      g.fillStyle = '#7c6a4d'; g.fillRect(-12, -9, 24, 18);
      g.fillStyle = '#5c4d36'; g.fillRect(-12, -9, 24, 5);
      g.fillStyle = '#efe6cf'; g.font = '700 5px "Public Sans", sans-serif'; g.fillText('LOST+FOUND', -12, 5);
      break;
    case 'vent':
      g.fillStyle = '#8f9399'; g.beginPath(); g.arc(0, 0, 6, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#3c3f44'; g.beginPath(); g.arc(0, 0, 4, 0, Math.PI * 2); g.fill();
      break;
    case 'pallets':
      for (let i = 0; i < 2; i++) {
        g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(-12 + i * 3, -8 + i * 3 + 4, 26, 18);
        g.fillStyle = '#8a6a44'; g.fillRect(-14 + i * 3, -10 + i * 3, 26, 18);
        g.strokeStyle = '#5a4329'; for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(-14 + i * 3, -10 + i * 3 + k * 5); g.lineTo(12 + i * 3, -10 + i * 3 + k * 5); g.stroke(); }
      }
      break;
    case 'busstop':
      g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(-36, -2, 76, 18);
      g.fillStyle = 'rgba(160,190,210,0.35)'; g.fillRect(-38, -6, 76, 16);
      g.strokeStyle = '#9aa4ab'; g.strokeRect(-37.5, -5.5, 75, 15);
      g.fillStyle = '#d9d2bd'; g.fillRect(16, -5, 20, 14);
      g.fillStyle = '#1d2c44'; g.font = '700 4px "Public Sans", sans-serif'; g.fillText('SEE SOMETHING', 17, 0); g.fillText('SHARE', 17, 5); g.fillText('EVERYTHING', 17, 9);
      break;
    case 'van':
      drawCar(g, { x: 0, y: 0, w: 2 * T, h: 2 * T + 4, rot: Math.PI / 2, color: '#e9ebee', kind: 'suv' });
      g.save(); g.rotate(Math.PI / 2);
      g.fillStyle = '#1d2c44'; g.font = '800 7px "Public Sans", sans-serif'; g.textAlign = 'center';
      g.fillText('HERD', -6, 3);
      g.fillStyle = '#c0392b'; g.fillRect(-26, -3, 3, 6);
      g.restore();
      break;
    case 'canopy':
      break; // drawn as an overlay above actors
    default:
      break;
  }
  g.restore();
}

// ---------- Light bake ----------
export const LIGHT_SCALE = 0.5;
export const GRID = 16;

export function bakeLights(map) {
  const lw = Math.ceil(W * T * LIGHT_SCALE), lh = Math.ceil(H * T * LIGHT_SCALE);
  const c = canvas(lw, lh);
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, lw, lh);
  g.globalCompositeOperation = 'lighter';
  const gw = (W * T) / GRID, gh = (H * T) / GRID;
  const grid = new Float32Array(gw * gh);
  for (const l of map.lights) {
    if (l.broken) continue;
    l.poly = map.visPoly(l.x, l.y, l.r, 0, Math.PI * 2, 180, F_HIGH);
    if (l.flicker || l.kind === 'tv') continue; // drawn live
    paintLight(g, l, LIGHT_SCALE, l.intensity);
  }
  // Gameplay light grid (includes flickering lights at their average).
  for (const l of map.lights) {
    if (l.broken) continue;
    const k = l.flicker ? 0.5 : l.kind === 'tv' ? 0.6 : 1;
    const x0 = Math.max(0, Math.floor((l.x - l.r) / GRID)), x1 = Math.min(gw - 1, Math.floor((l.x + l.r) / GRID));
    const y0 = Math.max(0, Math.floor((l.y - l.r) / GRID)), y1 = Math.min(gh - 1, Math.floor((l.y + l.r) / GRID));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const cx = (x + 0.5) * GRID, cy = (y + 0.5) * GRID;
      const d = Math.hypot(cx - l.x, cy - l.y);
      if (d > l.r) continue;
      if (!map.los(l.x, l.y, cx, cy, F_HIGH)) continue;
      const f = falloff(d / l.r) * l.intensity * k * (l.kind === 'window' || l.kind === 'tv' ? 0.6 : 1);
      grid[y * gw + x] += f;
    }
  }
  return { canvas: c, grid, gw, gh };
}

export function falloff(t) {
  if (t >= 1) return 0;
  const k = 1 - t;
  return k * k * (0.35 + 0.65 * k);
}

export function paintLight(g, l, scale, intensity, offset = { x: 0, y: 0 }) {
  const [r, gg, b] = l.color;
  const x = (l.x - offset.x) * scale, y = (l.y - offset.y) * scale, rad = l.r * scale;
  const grad = g.createRadialGradient(x, y, 0, x, y, rad);
  const a = intensity;
  grad.addColorStop(0, `rgba(${r},${gg},${b},${Math.min(1, a)})`);
  grad.addColorStop(0.18, `rgba(${r},${gg},${b},${Math.min(1, a * 0.82)})`);
  grad.addColorStop(0.45, `rgba(${r},${gg},${b},${a * 0.42})`);
  grad.addColorStop(0.75, `rgba(${r},${gg},${b},${a * 0.12})`);
  grad.addColorStop(1, `rgba(${r},${gg},${b},0)`);
  g.fillStyle = grad;
  g.beginPath();
  const p = l.poly;
  if (p) {
    g.moveTo((p[0] - offset.x) * scale, (p[1] - offset.y) * scale);
    for (let i = 2; i < p.length; i += 2) g.lineTo((p[i] - offset.x) * scale, (p[i + 1] - offset.y) * scale);
    g.closePath();
  } else {
    g.arc(x, y, rad, 0, Math.PI * 2);
  }
  g.fill();
}
