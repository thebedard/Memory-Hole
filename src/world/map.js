// Ward 9: the one neighbourhood the whole game happens in.
// The same tile grid feeds the night stealth level and the daytime GIS siting tool.

import { mulberry32 } from '../core/util.js';

export const T = 32;
export const W = 96;
export const H = 64;

export const TL = {
  VOID: 0, ROAD: 1, WALK: 2, GRASS: 3, BLDG: 4, HEDGE: 5, ALLEY: 6, PARK: 7,
  PLAZA: 8, FENCE: 9, WATER: 10, LOT: 11, DRIVE: 12, CAR: 13, PATH: 14, DUMP: 15,
};

// Flags per tile type.
export const F_MOVE = 1; // blocks movement
export const F_HIGH = 2; // blocks sight from high mounts (poles, drones, lamps)
export const F_LOW = 4; // blocks sight at street level (people, doorbells)

const FLAGS = new Uint8Array(32);
FLAGS[TL.VOID] = F_MOVE | F_HIGH | F_LOW;
FLAGS[TL.BLDG] = F_MOVE | F_HIGH | F_LOW;
FLAGS[TL.FENCE] = F_MOVE;
FLAGS[TL.WATER] = F_MOVE;
FLAGS[TL.CAR] = F_MOVE | F_LOW;
FLAGS[TL.DUMP] = F_MOVE | F_LOW;

// Street grid (inclusive tile ranges).
export const H_ROADS = [
  { name: 'Oak St', a: 9, b: 11 },
  { name: 'Liberty Ave', a: 29, b: 32 },
  { name: 'Elm St', a: 50, b: 52 },
];
export const V_ROADS = [
  { name: '1st St', a: 12, b: 14 },
  { name: 'Freedom St', a: 44, b: 46 },
  { name: 'Unity St', a: 76, b: 78 },
];
const X0 = 3, X1 = 92, Y0 = 3, Y1 = 60;

export const CAR_COLORS = [
  '#d9d8d2', '#a9adb3', '#2b2e33', '#6d1f24', '#22324f', '#c7b58f', '#3f4a3c', '#8c8f94', '#5a6470', '#e6e3da',
];

export class GameMap {
  constructor(seed = 1984) {
    this.seed = seed;
    this.tiles = new Uint8Array(W * H);
    this.buildings = [];
    this.houses = [];
    this.lights = [];
    this.poleSites = [];
    this.cars = [];
    this.trees = [];
    this.props = [];
    this.doors = [];
    this.windows = [];
    this.labels = [];
    this.landmarks = {};
    this.hideTiles = null;
    this.build();
  }

  idx(x, y) { return y * W + x; }
  get(x, y) { return x < 0 || y < 0 || x >= W || y >= H ? TL.VOID : this.tiles[y * W + x]; }
  set(x, y, t) { if (x >= 0 && y >= 0 && x < W && y < H) this.tiles[y * W + x] = t; }
  fill(x0, y0, x1, y1, t) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.set(x, y, t); }
  flags(x, y) { return FLAGS[this.get(x, y)]; }
  blocks(x, y, mask) { return (FLAGS[this.get(x, y)] & mask) !== 0; }
  blocksPx(px, py, mask) { return this.blocks(Math.floor(px / T), Math.floor(py / T), mask); }
  tileAt(px, py) { return this.get(Math.floor(px / T), Math.floor(py / T)); }

  building(x, y, w, h, kind, extra = {}) {
    this.fill(x, y, x + w - 1, y + h - 1, TL.BLDG);
    const b = { x, y, w, h, kind, ...extra, id: this.buildings.length };
    this.buildings.push(b);
    return b;
  }

  addLight(x, y, r, color, intensity = 1, extra = {}) {
    const l = { x, y, r, color, intensity, id: this.lights.length, ...extra };
    this.lights.push(l);
    return l;
  }

  build() {
    const rand = mulberry32(this.seed);
    this.rand = rand;
    this.tiles.fill(TL.VOID);

    // Base: everything inside the border starts as yard grass.
    this.fill(X0, Y0, X1, Y1, TL.GRASS);

    // Sidewalks first, then roads over them so crossings stay road.
    for (const r of H_ROADS) {
      this.fill(X0, r.a - 1, X1, r.a - 1, TL.WALK);
      this.fill(X0, r.b + 1, X1, r.b + 1, TL.WALK);
    }
    for (const r of V_ROADS) {
      this.fill(r.a - 1, Y0, r.a - 1, Y1, TL.WALK);
      this.fill(r.b + 1, Y0, r.b + 1, Y1, TL.WALK);
    }
    for (const r of H_ROADS) this.fill(X0, r.a, X1, r.b, TL.ROAD);
    for (const r of V_ROADS) this.fill(r.a, Y0, r.b, Y1, TL.ROAD);
    // Road-closed barriers where streets meet the dark edge.
    for (const r of H_ROADS) { this.fill(X0, r.a, X0, r.b, TL.FENCE); this.fill(X1, r.a, X1, r.b, TL.FENCE); }
    for (const r of V_ROADS) { this.fill(r.a, Y0, r.b, Y0, TL.FENCE); this.fill(r.a, Y1, r.b, Y1, TL.FENCE); }

    this.buildBlocks(rand);
    this.placeStreetlights(rand);
    this.placePoleSites();
    this.placeCars(rand);
    this.placeLabels();
    this.computeHide();
  }

  // ---------- Blocks ----------
  houseRowH(x0, x1, hy0, hy1, side, yard, hedgeY, rand, opts = {}) {
    // side: 'N' door on top edge (faces north street), 'S' door on bottom edge.
    for (const y of yard) this.fill(x0, y, x1, y, TL.GRASS);
    if (hedgeY !== null) this.fill(x0, hedgeY, x1, hedgeY, TL.HEDGE);
    let x = x0 + (rand() < 0.5 ? 1 : 0);
    while (x <= x1) {
      let w = 5 + Math.floor(rand() * 3);
      if (x + w - 1 > x1) {
        w = x1 - x + 1;
        if (w < 4) break;
      }
      const h = hy1 - hy0 + 1;
      const b = this.building(x, hy0, w, h, 'house', { roof: Math.floor(rand() * 6) });
      const dx = x + Math.floor(w / 2);
      const dy = side === 'N' ? hy0 : hy1;
      const doorPx = { x: (dx + 0.5) * T, y: side === 'N' ? hy0 * T : (hy1 + 1) * T };
      const door = { x: doorPx.x, y: doorPx.y, angle: side === 'N' ? -Math.PI / 2 : Math.PI / 2, house: b.id, tx: dx, ty: dy };
      b.door = door;
      this.doors.push(door);
      this.houses.push(b);
      // Walkway from the door to the sidewalk through the hedge.
      for (const y of yard) this.set(dx, y, TL.PATH);
      if (hedgeY !== null) this.set(dx, hedgeY, TL.PATH);
      // Lit windows and porch lights.
      if (rand() < 0.42) {
        const wx = x + 1 + Math.floor(rand() * (w - 2));
        const wy = side === 'N' ? hy0 : hy1;
        if (wx !== dx) this.windowLight(wx, wy, side, rand);
      }
      if (rand() < 0.3) {
        this.addLight(door.x, door.y + (side === 'N' ? -10 : 10), 64, [255, 196, 130], 0.75, { kind: 'porch' });
      }
      // Trash bins by the house.
      if (rand() < 0.4) this.props.push({ type: 'bin', x: (x + w - 0.5) * T - 6, y: (side === 'N' ? hy0 - 0.5 : hy1 + 1.5) * T });
      // Gap between houses.
      const gap = 1 + Math.floor(rand() * 2);
      const gx0 = x + w, gx1 = Math.min(x1, x + w + gap - 1);
      if (gx0 <= x1) {
        const r = rand();
        if (r < 0.32 && gap === 2 && !opts.noDrive) {
          // Driveway with a car.
          for (let gx = gx0; gx <= gx1; gx++) {
            this.fill(gx, Math.min(hy0, ...yard), gx, Math.max(hy1, ...yard), TL.DRIVE);
            if (hedgeY !== null) this.set(gx, hedgeY, TL.DRIVE);
          }
          if (rand() < 0.7) {
            const cy = side === 'N' ? hy0 : hy1 - 1;
            this.addCarTiles(gx0, cy, 1, 2, rand, Math.PI / 2);
          }
        } else if (r < 0.6) {
          // Fence between houses blocks the cut-through.
          for (let gx = gx0; gx <= gx1; gx++) this.fill(gx, hy0 + 1, gx, hy1 - 1, TL.FENCE);
        }
      }
      x += w + gap;
    }
  }

  houseRowV(y0, y1, hx0, hx1, side, yard, hedgeX, rand) {
    // side: 'E' door on right edge, 'W' door on left edge.
    for (const x of yard) this.fill(x, y0, x, y1, TL.GRASS);
    if (hedgeX !== null) this.fill(hedgeX, y0, hedgeX, y1, TL.HEDGE);
    let y = y0 + (rand() < 0.5 ? 1 : 0);
    while (y <= y1) {
      let h = 4 + Math.floor(rand() * 2);
      if (y + h - 1 > y1) { h = y1 - y + 1; if (h < 3) break; }
      const w = hx1 - hx0 + 1;
      const b = this.building(hx0, y, w, h, 'house', { roof: Math.floor(rand() * 6) });
      const dy = y + Math.floor(h / 2);
      const dx = side === 'E' ? hx1 : hx0;
      const door = { x: side === 'E' ? (hx1 + 1) * T : hx0 * T, y: (dy + 0.5) * T, angle: side === 'E' ? 0 : Math.PI, house: b.id, tx: dx, ty: dy };
      b.door = door;
      this.doors.push(door);
      this.houses.push(b);
      for (const x of yard) this.set(x, dy, TL.PATH);
      if (hedgeX !== null) this.set(hedgeX, dy, TL.PATH);
      if (rand() < 0.4) {
        const wy = y + Math.floor(rand() * h);
        if (wy !== dy) this.windowLight(side === 'E' ? hx1 : hx0, wy, side, rand);
      }
      if (rand() < 0.3) this.addLight(door.x + (side === 'E' ? 10 : -10), door.y, 64, [255, 196, 130], 0.75, { kind: 'porch' });
      const gap = 1;
      if (y + h <= y1 && rand() < 0.5) this.fill(hx0 + 1, y + h, hx1 - 1, y + h, TL.FENCE);
      y += h + gap;
    }
  }

  windowLight(tx, ty, side, rand) {
    const warm = rand() < 0.75;
    const color = warm ? [255, 206, 140] : [150, 190, 255]; // some windows glow TV-blue
    let x = (tx + 0.5) * T, y = (ty + 0.5) * T;
    if (side === 'N') y = ty * T - 4;
    if (side === 'S') y = (ty + 1) * T + 4;
    if (side === 'E') x = (tx + 1) * T + 4;
    if (side === 'W') x = tx * T - 4;
    this.windows.push({ x, y, side, color, tv: !warm });
    this.addLight(x, y, warm ? 72 : 60, color, warm ? 0.55 : 0.5, { kind: warm ? 'window' : 'tv' });
  }

  shop(x, y, w, h, name, opts = {}) {
    const b = this.building(x, y, w, h, 'shop', { name, open: !!opts.open, sign: opts.sign || name, signColor: opts.signColor || '#e8e2d0', facing: opts.facing || 'N' });
    const facing = b.facing;
    const cx = (x + w / 2) * T;
    const fy = facing === 'N' ? y * T : (y + h) * T;
    b.front = { x: cx, y: fy };
    if (opts.open) {
      // Storefront glow spills onto the sidewalk.
      const off = facing === 'N' ? -16 : 16;
      this.addLight(cx, fy + off, Math.max(110, w * T * 0.7), opts.lightColor || [210, 230, 255], 1.0, { kind: 'shop' });
    } else if (opts.neon) {
      const off = facing === 'N' ? -10 : 10;
      this.addLight(cx, fy + off, 70, opts.neon, 0.5, { kind: 'neon', flicker: opts.flicker, fy: fy + (facing === 'N' ? 3 : -3) });
    }
    return b;
  }

  buildBlocks(rand) {
    // ---- Row 0 (rows 3..7): small houses facing Oak St (south).
    for (const [x0, x1] of [[3, 10], [16, 42], [48, 74], [80, 92]]) {
      this.houseRowH(x0, x1, 3, 5, 'S', [6], 7, rand, { noDrive: true });
    }

    // ---- A1 (3..10 x 13..27): houses facing 1st St (east).
    this.houseRowV(13, 27, 4, 7, 'E', [8, 9], 10, rand);

    // ---- B1 (16..42 x 13..27)
    this.houseRowH(16, 42, 15, 18, 'N', [14], 13, rand);
    this.fill(16, 19, 42, 19, TL.GRASS);
    this.fill(16, 20, 42, 21, TL.ALLEY);
    // Commercial strip facing Liberty Ave (south).
    const kwik = this.shop(16, 22, 6, 6, 'Kwik Patriot', { open: true, facing: 'S', sign: 'KWIK PATRIOT  24 HRS', signColor: '#f0d36b', lightColor: [255, 238, 200] });
    this.fill(22, 22, 22, 27, TL.ALLEY);
    this.shop(23, 22, 5, 6, 'Freedom Vape & Phone Repair', { facing: 'S', neon: [255, 90, 200], flicker: true, sign: 'VAPE • PHONE REPAIR' });
    this.fill(28, 22, 32, 27, TL.LOT);
    this.fill(28, 22, 28, 25, TL.FENCE);
    const hub = this.building(33, 22, 10, 6, 'hub', { name: 'Community Safety Hub' });
    this.landmarks.hub = { x: 30.5 * T, y: 24.5 * T, tx: 30, ty: 24, name: 'Community Safety Hub' };
    this.addLight(30.5 * T, 22.6 * T, 150, [210, 225, 255], 1.0, { kind: 'flood' });
    this.addLight(37.5 * T, 28.4 * T, 120, [210, 225, 255], 0.9, { kind: 'flood' });
    this.props.push({ type: 'van', x: 30.5 * T, y: 25.6 * T, rot: Math.PI / 2 });
    this.fill(30, 25, 31, 26, TL.CAR);
    hub.door = { x: 37.5 * T, y: 28 * T };
    kwik.door = { x: 18.5 * T, y: 28 * T };
    this.props.push({ type: 'dumpster', x: 25 * T, y: 20.5 * T });
    this.set(24, 20, TL.DUMP);

    // ---- C1 (48..74 x 13..27): Unity Park.
    this.fill(48, 13, 74, 27, TL.PARK);
    // Perimeter hedges with gaps at the paths.
    this.fill(48, 13, 74, 13, TL.HEDGE);
    this.fill(48, 27, 74, 27, TL.HEDGE);
    this.fill(48, 13, 48, 27, TL.HEDGE);
    this.fill(74, 13, 74, 27, TL.HEDGE);
    this.fill(48, 20, 74, 20, TL.PATH);
    this.fill(61, 13, 61, 27, TL.PATH);
    this.fill(55, 21, 55, 27, TL.PATH);
    // Pond.
    this.fill(51, 15, 57, 18, TL.WATER);
    this.set(51, 15, TL.PARK); this.set(57, 15, TL.PARK); this.set(51, 18, TL.PARK); this.set(57, 18, TL.PARK);
    // Avian Wellness Station: the pigeon charging tower.
    this.building(69, 15, 2, 2, 'tower', { name: 'Avian Wellness Station' });
    this.landmarks.tower = { x: 70 * T, y: 17.6 * T, name: 'Avian Wellness Station' };
    this.addLight(70 * T, 15 * T - 6, 70, [120, 200, 255], 0.6, { kind: 'tower' });
    // Shrubs.
    for (const [x0, y0, x1, y1] of [[63, 23, 66, 24], [50, 23, 52, 25], [68, 22, 72, 22], [58, 14, 59, 15], [65, 16, 66, 18], [49, 21, 50, 21]]) this.fill(x0, y0, x1, y1, TL.HEDGE);
    // Park lamps along the paths.
    for (const [lx, ly] of [[52, 20], [66, 20], [61, 16], [61, 24], [71, 20]]) {
      this.addLight((lx + 0.5) * T, (ly + 0.5) * T, 120, [255, 214, 160], 0.8, { kind: 'parklamp', pole: true });
    }
    this.props.push({ type: 'bench', x: 58.5 * T, y: 21.4 * T, rot: 0 }, { type: 'bench', x: 64.5 * T, y: 19.6 * T, rot: Math.PI }, { type: 'bench', x: 60 * T + 4, y: 25.5 * T, rot: Math.PI / 2 });
    for (let i = 0; i < 42; i++) {
      const tx = 49 + rand() * 25, ty = 14 + rand() * 13;
      const t = this.get(Math.floor(tx), Math.floor(ty));
      if (t === TL.PARK || t === TL.HEDGE) this.trees.push({ x: tx * T, y: ty * T, r: 30 + rand() * 22, hue: rand() });
    }

    // ---- D1 (80..92 x 13..27): Ward 9 Public Library.
    this.fill(80, 13, 92, 27, TL.PLAZA);
    const lib = this.building(84, 14, 9, 10, 'library', { name: 'Ward 9 Public Library' });
    lib.door = { x: 84 * T, y: 19 * T };
    this.fill(80, 14, 80, 16, TL.HEDGE);
    this.fill(80, 22, 80, 24, TL.HEDGE);
    this.fill(85, 25, 92, 26, TL.HEDGE);
    this.landmarks.library = { x: 82.5 * T, y: 19.5 * T, tx: 82, ty: 19, name: 'Library book drop' };
    this.props.push({ type: 'bookdrop', x: 82.5 * T, y: 19.5 * T });
    this.addLight(83.2 * T, 17 * T, 90, [255, 220, 170], 0.7, { kind: 'wall' });
    this.trees.push({ x: 81.5 * T, y: 25.5 * T, r: 34, hue: 0.3 }, { x: 90 * T, y: 13.6 * T, r: 30, hue: 0.6 });

    // ---- A2 (3..10 x 34..48): Harmony Court Apartments (home).
    this.fill(3, 34, 10, 48, TL.GRASS);
    const apt = this.building(3, 35, 5, 11, 'apartments', { name: 'Harmony Court Apartments' });
    this.fill(8, 34, 10, 48, TL.LOT);
    this.fill(3, 34, 7, 34, TL.HEDGE);
    this.fill(3, 48, 7, 48, TL.HEDGE);
    this.landmarks.home = { x: 8.5 * T, y: 40.5 * T, tx: 8, ty: 40, name: 'Home (Harmony Ct. Apt 3B)' };
    apt.door = { x: 8 * T, y: 40.5 * T };
    this.addLight(8 * T + 8, 40.5 * T, 70, [255, 210, 150], 0.7, { kind: 'porch' });
    this.addCarTiles(10, 36, 1, 2, rand, Math.PI / 2);
    this.addCarTiles(10, 44, 1, 2, rand, -Math.PI / 2);
    for (const wy of [37, 39, 42, 44]) if (rand() < 0.6) this.windowLight(7, wy, 'E', rand);

    // ---- B2 (16..42 x 34..48)
    this.shop(16, 34, 7, 6, 'Grace Diner', { neon: [255, 80, 80], sign: 'GRACE DINER', signColor: '#e05a4f' });
    this.fill(23, 34, 23, 39, TL.ALLEY);
    this.shop(24, 34, 6, 6, 'Patriot Check Cashing', { neon: [90, 255, 140], sign: 'CHECKS CASHED', signColor: '#7fdc8f' });
    this.shop(30, 34, 6, 6, 'Pawn & Loan', { sign: 'PAWN & LOAN' });
    this.fill(36, 34, 36, 39, TL.ALLEY);
    this.shop(37, 34, 6, 6, 'Ward 9 Pharmacy', { neon: [80, 200, 255], sign: 'PHARMACY', signColor: '#8fcff0' });
    this.fill(16, 40, 42, 41, TL.ALLEY);
    this.houseRowH(16, 42, 43, 46, 'S', [47], 48, rand);
    this.fill(16, 42, 42, 42, TL.GRASS);
    this.props.push({ type: 'dumpster', x: 20 * T, y: 40.5 * T }, { type: 'dumpster', x: 33 * T, y: 40.5 * T });
    this.set(19, 40, TL.DUMP); this.set(32, 40, TL.DUMP);
    this.addLight(29.5 * T, 40 * T, 80, [190, 210, 255], 0.55, { kind: 'alley' });

    // ---- C2 (48..74 x 34..48)
    this.fill(48, 34, 54, 39, TL.LOT);
    this.addCarTiles(50, 36, 1, 2, rand, Math.PI / 2);
    this.addCarTiles(53, 36, 1, 2, rand, Math.PI / 2);
    const suds = this.shop(55, 34, 8, 6, 'Suds & Sundries', { open: true, sign: 'SUDS & SUNDRIES  LAUNDROMAT 24/7', signColor: '#9fd8ff', lightColor: [200, 232, 255] });
    suds.door = { x: 59 * T, y: 34 * T };
    this.shop(63, 34, 6, 6, 'Liberty Mattress', { sign: 'LIBERTY MATTRESS' });
    this.shop(69, 34, 6, 6, 'E-Z Tax', { neon: [255, 210, 90], sign: 'E-Z TAX', signColor: '#f0c35a' });
    this.fill(48, 40, 74, 41, TL.ALLEY);
    this.houseRowH(48, 74, 43, 46, 'S', [47], 48, rand);
    this.fill(48, 42, 74, 42, TL.GRASS);
    this.landmarks.laundromat = { x: 59.5 * T, y: 40.5 * T, tx: 59, ty: 40, name: 'Lost & Found bin, behind Suds & Sundries' };
    this.props.push({ type: 'lostfound', x: 59.5 * T, y: 40.4 * T });
    this.props.push({ type: 'vent', x: 57.5 * T, y: 40 * T - 4 });
    this.addLight(59.5 * T, 40 * T, 74, [180, 220, 255], 0.55, { kind: 'alley' });
    this.props.push({ type: 'dumpster', x: 66 * T, y: 40.5 * T });
    this.set(65, 40, TL.DUMP);

    // ---- D2 (80..92 x 34..48): Liberty Fuel + houses facing Unity St.
    this.fill(80, 34, 92, 39, TL.LOT);
    this.building(88, 35, 4, 3, 'kiosk', { name: 'Liberty Fuel' });
    this.props.push({ type: 'canopy', x: 83.5 * T, y: 36.5 * T });
    this.addLight(83.5 * T, 36.5 * T, 190, [225, 240, 255], 1.0, { kind: 'canopy' });
    this.addLight(90 * T, 38.5 * T, 90, [235, 245, 255], 0.8, { kind: 'shop' });
    this.fill(80, 40, 92, 40, TL.GRASS);
    this.houseRowV(41, 48, 83, 87, 'W', [81, 82], 80, rand);
    this.fill(88, 41, 92, 48, TL.GRASS);

    // ---- Row 3 (54..60): houses facing Elm St (north).
    for (const [x0, x1] of [[3, 10], [16, 42], [48, 74]]) {
      this.houseRowH(x0, x1, 56, 59, 'N', [55], 54, rand);
      this.fill(x0, 60, x1, 60, TL.GRASS);
    }

    // ---- D3 (80..92 x 54..60): Old Print Works.
    this.fill(80, 54, 92, 60, TL.LOT);
    const pw = this.building(84, 56, 9, 5, 'warehouse', { name: 'Old Print Works' });
    this.fill(83, 54, 92, 54, TL.FENCE);
    this.landmarks.printworks = { x: 83.2 * T, y: 58.5 * T, tx: 83, ty: 58, name: 'Old Print Works loading dock' };
    pw.door = { x: 84 * T, y: 58.5 * T };
    this.addLight(83.4 * T, 57 * T, 60, [255, 180, 110], 0.4, { kind: 'wall', flicker: true });
    this.props.push({ type: 'pallets', x: 81.5 * T, y: 59.2 * T }, { type: 'pallets', x: 81.2 * T, y: 56.4 * T });

    // Yard trees.
    for (let i = 0; i < 70; i++) {
      const tx = X0 + rand() * (X1 - X0), ty = Y0 + rand() * (Y1 - Y0);
      const t = this.get(Math.floor(tx), Math.floor(ty));
      if (t === TL.GRASS && rand() < 0.8) this.trees.push({ x: tx * T, y: ty * T, r: 24 + rand() * 18, hue: rand() });
    }
    // Woods along the border.
    for (let i = 0; i < 160; i++) {
      const side = Math.floor(rand() * 4);
      let x, y;
      if (side === 0) { x = rand() * W; y = rand() * 3; }
      else if (side === 1) { x = rand() * W; y = H - rand() * 3; }
      else if (side === 2) { x = rand() * 3; y = rand() * H; }
      else { x = W - rand() * 3; y = rand() * H; }
      this.trees.push({ x: x * T, y: y * T, r: 34 + rand() * 26, hue: rand(), dark: true });
    }

    // Mailboxes and hydrants along sidewalks.
    for (let i = 0; i < 50; i++) {
      const tx = Math.floor(X0 + rand() * (X1 - X0)), ty = Math.floor(Y0 + rand() * (Y1 - Y0));
      if (this.get(tx, ty) === TL.WALK) this.props.push({ type: rand() < 0.5 ? 'hydrant' : 'mailbox', x: (tx + 0.5) * T, y: (ty + 0.5) * T });
    }
    // Bus stop on Liberty.
    this.props.push({ type: 'busstop', x: 40 * T, y: 33.5 * T });
  }

  addCarTiles(tx, ty, w, h, rand, rot) {
    for (let y = ty; y < ty + h; y++) for (let x = tx; x < tx + w; x++) {
      if (this.flags(x, y) & F_MOVE) return;
    }
    this.fill(tx, ty, tx + w - 1, ty + h - 1, TL.CAR);
    this.cars.push({ x: (tx + w / 2) * T, y: (ty + h / 2) * T, w: w * T, h: h * T, rot, color: CAR_COLORS[Math.floor(rand() * CAR_COLORS.length)], kind: rand() < 0.25 ? 'suv' : 'sedan' });
  }

  isIntersection(tx, ty) {
    const inH = H_ROADS.some((r) => ty >= r.a - 1 && ty <= r.b + 1);
    const inV = V_ROADS.some((r) => tx >= r.a - 1 && tx <= r.b + 1);
    return inH && inV;
  }

  nearIntersection(tx, ty, m) {
    const nearH = H_ROADS.some((r) => ty >= r.a - 1 - m && ty <= r.b + 1 + m);
    const nearV = V_ROADS.some((r) => tx >= r.a - 1 - m && tx <= r.b + 1 + m);
    return nearH && nearV;
  }

  placeStreetlights(rand) {
    const lamp = (tx, ty, ox, oy) => {
      if (this.get(tx, ty) !== TL.WALK) return;
      const broken = rand() < 0.16;
      const flicker = !broken && rand() < 0.08;
      this.addLight((tx + 0.5) * T + ox, (ty + 0.5) * T + oy, 215, [255, 170, 88], 1.0, {
        kind: 'street', pole: true, broken, flicker, base: { x: (tx + 0.5) * T, y: (ty + 0.5) * T },
      });
    };
    for (const r of H_ROADS) {
      let k = 0;
      for (let x = 6; x <= 90; x += 9) {
        if (k++ % 2 === 0) lamp(x, r.a - 1, 0, 10);
        else lamp(x, r.b + 1, 0, -10);
      }
    }
    for (const r of V_ROADS) {
      let k = 0;
      for (let y = 6; y <= 58; y += 9) {
        if (this.nearIntersection(r.a, y, 1)) { k++; continue; }
        if (k++ % 2 === 0) lamp(r.a - 1, y, 10, 0);
        else lamp(r.b + 1, y, -10, 0);
      }
    }
  }

  placePoleSites() {
    let n = 0;
    const add = (tx, ty, dirs, label, extra = {}) => {
      if (this.get(tx, ty) !== TL.WALK && !extra.alley) return;
      const id = `S${String(++n).padStart(2, '0')}`;
      this.poleSites.push({ id, tx, ty, x: (tx + 0.5) * T, y: (ty + 0.5) * T, dirs, label, ...extra });
    };
    const E = 0, S = Math.PI / 2, Wd = Math.PI, N = -Math.PI / 2;
    for (const hr of H_ROADS) for (const vr of V_ROADS) {
      const name = `${hr.name} & ${vr.name}`;
      add(vr.a - 1, hr.a - 1, [Wd, N, E, S], `${name} (NW)`, { corner: true });
      add(vr.b + 1, hr.a - 1, [E, N, Wd, S], `${name} (NE)`, { corner: true });
      add(vr.a - 1, hr.b + 1, [Wd, S, E, N], `${name} (SW)`, { corner: true });
      add(vr.b + 1, hr.b + 1, [E, S, Wd, N], `${name} (SE)`, { corner: true });
    }
    // Mid-block sites.
    const xs = [[4, 10], [16, 42], [48, 74], [80, 91]];
    for (const hr of H_ROADS) {
      xs.forEach(([a, b], i) => {
        const mx = Math.floor((a + b) / 2);
        const north = i % 2 === 0;
        add(mx, north ? hr.a - 1 : hr.b + 1, [Wd, E], `${hr.name}, mid-block`, { mid: true });
      });
    }
    const ys = [[4, 7], [13, 27], [34, 48], [54, 59]];
    for (const vr of V_ROADS) {
      ys.forEach(([a, b], i) => {
        const my = Math.floor((a + b) / 2);
        const west = i % 2 === 0;
        add(west ? vr.a - 1 : vr.b + 1, my, [N, S], `${vr.name}, mid-block`, { mid: true });
      });
    }
    // Alley mouths (unlocked by the Alley Safety Initiative).
    add(16, 20, [E], 'Alley behind Oak St (west mouth)', { alley: true });
    add(42, 41, [Wd], 'Alley behind Liberty (B2, east mouth)', { alley: true });
    add(48, 41, [E], 'Alley behind Liberty (C2, west mouth)', { alley: true });
    add(74, 40, [Wd], 'Alley behind Liberty (C2, east mouth)', { alley: true });
  }

  siteById(id) { return this.poleSites.find((s) => s.id === id); }
  siteByLabel(label) { return this.poleSites.find((s) => s.label === label); }

  placeCars(rand) {
    for (const r of H_ROADS) {
      for (const lane of [r.a, r.b]) {
        for (let x = X0 + 2; x < X1 - 2; x += 3) {
          if (this.nearIntersection(x, lane, 1) || this.nearIntersection(x + 1, lane, 1)) continue;
          if (rand() < 0.42) this.addCarTiles(x, lane, 2, 1, rand, lane === r.a ? Math.PI : 0);
        }
      }
    }
    for (const r of V_ROADS) {
      for (const lane of [r.a, r.b]) {
        for (let y = Y0 + 2; y < Y1 - 2; y += 3) {
          if (this.nearIntersection(lane, y, 1) || this.nearIntersection(lane, y + 1, 1)) continue;
          if (rand() < 0.38) this.addCarTiles(lane, y, 1, 2, rand, lane === r.a ? Math.PI / 2 : -Math.PI / 2);
        }
      }
    }
  }

  placeLabels() {
    for (const r of H_ROADS) this.labels.push({ text: r.name, x: 30 * T, y: ((r.a + r.b + 1) / 2) * T, rot: 0 });
    for (const r of V_ROADS) this.labels.push({ text: r.name, x: ((r.a + r.b + 1) / 2) * T, y: 44 * T, rot: -Math.PI / 2 });
    this.labels.push({ text: 'Unity Park', x: 61 * T, y: 17 * T, rot: 0, area: true });
  }

  computeHide() {
    this.hideTiles = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) this.hideTiles[i] = this.tiles[i] === TL.HEDGE ? 1 : 0;
  }

  // ---------- Queries ----------
  raycast(x0, y0, dx, dy, maxDist, mask) {
    let tx = Math.floor(x0 / T), ty = Math.floor(y0 / T);
    const stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1;
    const tDeltaX = dx !== 0 ? Math.abs(T / dx) : Infinity;
    const tDeltaY = dy !== 0 ? Math.abs(T / dy) : Infinity;
    let tMaxX = dx > 0 ? ((tx + 1) * T - x0) / dx : dx < 0 ? (tx * T - x0) / dx : Infinity;
    let tMaxY = dy > 0 ? ((ty + 1) * T - y0) / dy : dy < 0 ? (ty * T - y0) / dy : Infinity;
    let t = 0;
    for (let i = 0; i < 256; i++) {
      if (tMaxX < tMaxY) { t = tMaxX; tMaxX += tDeltaX; tx += stepX; }
      else { t = tMaxY; tMaxY += tDeltaY; ty += stepY; }
      if (t >= maxDist) return maxDist;
      if (this.blocks(tx, ty, mask)) return t;
    }
    return maxDist;
  }

  los(x0, y0, x1, y1, mask) {
    const d = Math.hypot(x1 - x0, y1 - y0);
    if (d < 1) return true;
    return this.raycast(x0, y0, (x1 - x0) / d, (y1 - y0) / d, d, mask) >= d - 0.5;
  }

  // Visibility polygon points for a cone or full circle.
  visPoly(x, y, r, a0, a1, rays, mask) {
    const pts = [];
    for (let i = 0; i <= rays; i++) {
      const a = a0 + ((a1 - a0) * i) / rays;
      const dx = Math.cos(a), dy = Math.sin(a);
      const d = this.raycast(x, y, dx, dy, r, mask);
      pts.push(x + dx * d, y + dy * d);
    }
    return pts;
  }

  walkable(tx, ty) { return (this.flags(tx, ty) & F_MOVE) === 0; }

  // A* on the tile grid with 8 neighbours (no corner cutting).
  findPath(sx, sy, gx, gy, maxNodes = 6000) {
    if (!this.walkable(gx, gy)) {
      const near = this.nearestWalkable(gx, gy);
      if (!near) return null;
      [gx, gy] = near;
    }
    if (!this.walkable(sx, sy)) {
      const near = this.nearestWalkable(sx, sy);
      if (!near) return null;
      [sx, sy] = near;
    }
    const start = sy * W + sx, goal = gy * W + gx;
    const g = new Float32Array(W * H).fill(Infinity);
    const came = new Int32Array(W * H).fill(-1);
    const closed = new Uint8Array(W * H);
    const heap = [];
    const push = (n, f) => {
      heap.push([f, n]);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1, r = l + 1;
          let m = i;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return top;
    };
    const hfn = (n) => {
      const x = n % W, y = (n / W) | 0;
      const dx = Math.abs(x - gx), dy = Math.abs(y - gy);
      return dx + dy + (Math.SQRT2 - 2) * Math.min(dx, dy);
    };
    g[start] = 0;
    push(start, hfn(start));
    let count = 0;
    const dirs = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
    while (heap.length && count++ < maxNodes) {
      const [, n] = pop();
      if (n === goal) break;
      if (closed[n]) continue;
      closed[n] = 1;
      const x = n % W, y = (n / W) | 0;
      for (const [dx, dy, c] of dirs) {
        const nx = x + dx, ny = y + dy;
        if (!this.walkable(nx, ny)) continue;
        if (dx && dy && (!this.walkable(x + dx, y) || !this.walkable(x, y + dy))) continue;
        const m = ny * W + nx;
        const t = this.get(nx, ny);
        const cost = c * (t === TL.HEDGE ? 1.6 : t === TL.ROAD ? 1.15 : 1);
        const ng = g[n] + cost;
        if (ng < g[m]) {
          g[m] = ng;
          came[m] = n;
          push(m, ng + hfn(m));
        }
      }
    }
    if (came[goal] === -1 && goal !== start) return null;
    const path = [];
    let c = goal;
    while (c !== -1 && c !== start) {
      path.push({ x: ((c % W) + 0.5) * T, y: (((c / W) | 0) + 0.5) * T });
      c = came[c];
    }
    path.reverse();
    return path;
  }

  nearestWalkable(tx, ty) {
    for (let r = 1; r < 6; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (this.walkable(tx + dx, ty + dy)) return [tx + dx, ty + dy];
      }
    }
    return null;
  }
}

let shared = null;
export function getMap() {
  if (!shared) shared = new GameMap(1984);
  return shared;
}
