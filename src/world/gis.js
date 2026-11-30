// Flat "municipal GIS" rendering of Ward 9 and HERD coverage maths.
// The day's siting tool and the night's map overlay both use it.

import { T, W, H, TL, F_HIGH, H_ROADS, V_ROADS } from './map.js';

export const HERD_RANGE = 320;
export const HERD_HALF = 0.55;
export const HERD_OFFSET = 14;

const GIS = {
  bg: '#e9e6de',
  block: '#f4f2ec',
  road: '#ffffff',
  roadEdge: '#cfcac0',
  walk: '#ebe8e1',
  bldg: '#d3cec4',
  bldgEdge: '#b9b3a7',
  park: '#cfe0c2',
  water: '#b9d3e6',
  lot: '#e1ddd5',
  alley: '#e4e0d8',
  hedge: '#bcd4ad',
  corridor: 'rgba(245, 196, 50, 0.42)',
  covered: 'rgba(22, 46, 81, 0.55)',
};

export function nodeOrigin(site, dir) {
  return { x: site.x + Math.cos(dir) * HERD_OFFSET, y: site.y + Math.sin(dir) * HERD_OFFSET };
}

const coverCache = new Map();

// Every road or alley tile a node at (site, dir) can see.
export function nodeCover(map, site, dir) {
  const key = `${site.id}:${dir.toFixed(3)}`;
  if (coverCache.has(key)) return coverCache.get(key);
  const o = nodeOrigin(site, dir);
  const out = [];
  const r = HERD_RANGE;
  const x0 = Math.max(0, Math.floor((o.x - r) / T)), x1 = Math.min(W - 1, Math.floor((o.x + r) / T));
  const y0 = Math.max(0, Math.floor((o.y - r) / T)), y1 = Math.min(H - 1, Math.floor((o.y + r) / T));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const t = map.get(x, y);
    if (t !== TL.ROAD && t !== TL.CAR && t !== TL.ALLEY) continue;
    const cx = (x + 0.5) * T, cy = (y + 0.5) * T;
    const dx = cx - o.x, dy = cy - o.y;
    const d = Math.hypot(dx, dy);
    if (d > r) continue;
    let a = Math.atan2(dy, dx) - dir;
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    if (Math.abs(a) > HERD_HALF) continue;
    if (!map.los(o.x, o.y, cx, cy, F_HIGH)) continue;
    out.push(y * W + x);
  }
  const arr = Int32Array.from(out);
  coverCache.set(key, arr);
  return arr;
}

const corridorCache = new Map();

export function corridorMask(map, corridors, alleys) {
  const key = corridors.join('|') + (alleys ? '|A' : '');
  if (corridorCache.has(key)) return corridorCache.get(key);
  const mask = new Uint8Array(W * H);
  for (const r of H_ROADS) {
    if (!corridors.includes(r.name)) continue;
    for (let y = r.a; y <= r.b; y++) for (let x = 4; x <= 91; x++) {
      const t = map.get(x, y);
      if (t === TL.ROAD || t === TL.CAR) mask[y * W + x] = 1;
    }
  }
  for (const r of V_ROADS) {
    if (!corridors.includes(r.name)) continue;
    for (let x = r.a; x <= r.b; x++) for (let y = 4; y <= 59; y++) {
      const t = map.get(x, y);
      if (t === TL.ROAD || t === TL.CAR) mask[y * W + x] = 1;
    }
  }
  if (alleys) for (let i = 0; i < W * H; i++) if (map.tiles[i] === TL.ALLEY) mask[i] = 1;
  let total = 0;
  for (let i = 0; i < mask.length; i++) total += mask[i];
  const res = { mask, total };
  corridorCache.set(key, res);
  return res;
}

export function coverage(map, nodes, corridors, alleys) {
  const { mask, total } = corridorMask(map, corridors, alleys);
  const covered = new Uint8Array(W * H);
  let n = 0;
  for (const nd of nodes) {
    const site = map.siteById(nd.siteId);
    if (!site) continue;
    for (const i of nodeCover(map, site, nd.dir)) {
      if (mask[i] && !covered[i]) { covered[i] = 1; n++; }
    }
  }
  return { covered, count: n, total, pct: total ? n / total : 0 };
}

export function greedyBest(map, existing, units, corridors, alleys) {
  const nodes = existing.slice();
  const used = new Set(existing.map((n) => n.siteId));
  for (let k = 0; k < units; k++) {
    const base = coverage(map, nodes, corridors, alleys);
    let best = null, bestGain = -1;
    for (const s of map.poleSites) {
      if (used.has(s.id)) continue;
      if (s.alley && !alleys) continue;
      for (const dir of s.dirs) {
        let gain = 0;
        const { mask } = corridorMask(map, corridors, alleys);
        for (const i of nodeCover(map, s, dir)) if (mask[i] && !base.covered[i]) gain++;
        if (gain > bestGain) { bestGain = gain; best = { siteId: s.id, dir }; }
      }
    }
    if (!best) break;
    nodes.push(best);
    used.add(best.siteId);
  }
  const res = coverage(map, nodes, corridors, alleys);
  res.nodes = nodes.slice(existing.length);
  return res;
}

// Draw the whole map flat. `s` is pixels per tile.
export function drawGIS(g, map, s, opts = {}) {
  g.save();
  g.fillStyle = GIS.bg;
  g.fillRect(0, 0, W * s, H * s);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = map.get(x, y);
    let c = null;
    switch (t) {
      case TL.ROAD: case TL.CAR: c = GIS.road; break;
      case TL.WALK: c = GIS.walk; break;
      case TL.GRASS: case TL.DRIVE: case TL.PATH: c = GIS.block; break;
      case TL.HEDGE: c = GIS.hedge; break;
      case TL.PARK: c = GIS.park; break;
      case TL.WATER: c = GIS.water; break;
      case TL.LOT: case TL.PLAZA: c = GIS.lot; break;
      case TL.ALLEY: case TL.DUMP: c = GIS.alley; break;
      case TL.FENCE: c = GIS.block; break;
      case TL.BLDG: c = GIS.bldg; break;
      default: c = '#dcd8cf';
    }
    g.fillStyle = c;
    g.fillRect(x * s, y * s, s + 0.5, s + 0.5);
  }
  // Building outlines.
  g.strokeStyle = GIS.bldgEdge;
  g.lineWidth = 1;
  for (const b of map.buildings) g.strokeRect(b.x * s + 0.5, b.y * s + 0.5, b.w * s - 1, b.h * s - 1);
  // Road edges.
  g.strokeStyle = GIS.roadEdge;
  for (const r of H_ROADS) { g.beginPath(); g.moveTo(3 * s, r.a * s); g.lineTo(93 * s, r.a * s); g.moveTo(3 * s, (r.b + 1) * s); g.lineTo(93 * s, (r.b + 1) * s); g.stroke(); }
  for (const r of V_ROADS) { g.beginPath(); g.moveTo(r.a * s, 3 * s); g.lineTo(r.a * s, 61 * s); g.moveTo((r.b + 1) * s, 3 * s); g.lineTo((r.b + 1) * s, 61 * s); g.stroke(); }

  // Priority corridors and coverage.
  if (opts.corridors) {
    const { mask } = corridorMask(map, opts.corridors, opts.alleys);
    // One path per overlay, so translucent tiles never double up at the seams.
    g.fillStyle = GIS.corridor;
    g.beginPath();
    for (let i = 0; i < mask.length; i++) if (mask[i] && !(opts.covered && opts.covered[i])) g.rect((i % W) * s, ((i / W) | 0) * s, s, s);
    g.fill();
    if (opts.covered) {
      g.fillStyle = GIS.covered;
      g.beginPath();
      for (let i = 0; i < mask.length; i++) if (mask[i] && opts.covered[i]) g.rect((i % W) * s, ((i / W) | 0) * s, s, s);
      g.fill();
    }
  }

  // Labels.
  g.fillStyle = '#6b665d';
  g.font = `600 ${Math.max(9, s * 0.95)}px "Public Sans", sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const l of map.labels) {
    g.save();
    g.translate((l.x / T) * s, (l.y / T) * s);
    g.rotate(l.rot);
    g.fillStyle = l.area ? '#5f7a52' : '#8a857b';
    g.fillText(l.text.toUpperCase(), 0, 0);
    g.restore();
  }
  // Landmarks.
  if (opts.landmarks !== false) {
    g.font = `600 ${Math.max(9, s * 0.85)}px "Public Sans", sans-serif`;
    for (const b of map.buildings) {
      if (!b.name || b.kind === 'house') continue;
      if (b.kind === 'shop' && !b.open && !['Grace Diner'].includes(b.name)) continue;
      g.fillStyle = '#5c574e';
      g.fillText(b.name, (b.x + b.w / 2) * s, (b.y + b.h / 2) * s);
    }
  }
  g.restore();
}

export function drawConeGIS(g, map, s, site, dir, style) {
  const o = nodeOrigin(site, dir);
  const pts = map.visPoly(o.x, o.y, HERD_RANGE, dir - HERD_HALF, dir + HERD_HALF, 28, F_HIGH);
  g.beginPath();
  g.moveTo((o.x / T) * s, (o.y / T) * s);
  for (let i = 0; i < pts.length; i += 2) g.lineTo((pts[i] / T) * s, (pts[i + 1] / T) * s);
  g.closePath();
  g.fillStyle = style.fill;
  g.fill();
  if (style.stroke) { g.strokeStyle = style.stroke; g.lineWidth = 1; g.stroke(); }
}

export function drawPin(g, x, y, s, { color = '#1d3a63', ring = '#fff', r = 0.55, label = null } = {}) {
  g.save();
  g.fillStyle = color;
  g.strokeStyle = ring;
  g.lineWidth = 1.5;
  g.beginPath();
  g.arc(x, y, Math.max(4, s * r), 0, Math.PI * 2);
  g.fill();
  g.stroke();
  if (label) {
    g.fillStyle = '#fff';
    g.font = `700 ${Math.max(7, s * 0.6)}px "Public Sans", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, x, y + 0.5);
  }
  g.restore();
}
