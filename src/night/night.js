// The night: top-down stealth through Ward 9.

import { T, W, H, TL, F_MOVE, F_HIGH, F_LOW, H_ROADS, V_ROADS } from '../world/map.js';
import { drawPlayer, drawAmbassador, drawPigeon, drawHerdPole, drawDoorbell, drawPhoneOnGround, drawMarker, drawPerson } from '../world/sprites.js';
import { paintLight, LIGHT_SCALE, GRID } from '../world/art.js';
import { HERD_RANGE, HERD_HALF, HERD_OFFSET, drawGIS, drawConeGIS, drawPin } from '../world/gis.js';
import { ROUTES, FLIGHTS, JO_MEETING, NIGHT_REPORT_LINES, PLAYER } from '../content/days.js';
import { audio } from '../core/audio.js';
import { input } from '../core/input.js';
import { clamp, lerp, angleDiff, approachAngle, hash2, fmtClock, el, mulberry32 } from '../core/util.js';
import { applyDelta, trustLabel } from '../core/state.js';
import { sealSVG } from '../portal/seal.js';

export const NIGHT_SECONDS = 480; // 11 PM to 5 AM
const SPEED = { walk: 98, sneak: 56, run: 172 };
const PLAYER_R = 9;
const AMB = { range: 236, half: 0.5, near: 46, walk: 66, fast: 104, chase: 150 };
const PENALTY = { herd: 40, pigeon: 30, doorbell: 22, audio: 14, caught: 180, curfew: 100, phone: 60 };
const AMBIENT = [50, 57, 88];

export class NightScene {
  constructor(app, opts) {
    this.app = app;
    this.map = app.map;
    this.art = app.art;
    this.lightBake = app.lightBake;
    this.mode = opts.mode || 'play';
    this.run = opts.run || null;
    this.cfg = opts.night;
    this.dayN = opts.dayN || 1;
    this.t = 0;
    this.clock = 0;
    this.paused = false;
    this.modalOpen = false;
    this.ended = false;
    this.flash = 0;
    this.shake = 0;
    this.flags = 0;
    this.personOfInterest = false;
    this.notes = [];
    this.rings = [];
    this.splashes = [];
    this.snapCount = 0;
    this.report = { herd: 0, pigeon: 0, doorbell: 0, audio: 0, pings: 0, evidence: [], trust0: this.run ? this.run.trust : 0, hum0: this.run ? this.run.humanity : 0 };
    this.rand = mulberry32(1000 + this.dayN * 77);
    this.cam = { x: 0, y: 0, zoom: 1.4 };
    this.setup();
  }

  // ---------- Setup ----------
  setup() {
    const m = this.map;
    const cfg = this.cfg;
    const home = m.landmarks.home;
    this.player = { x: home.x + 22, y: home.y, angle: 0, mode: 'walk', walkPhase: 0, speedNorm: 0, hasPhone: true, hidden: false, stepDist: 0, vx: 0, vy: 0, inHedge: false };
    this.phone = { x: 0, y: 0, onGround: false, pingT: 22, pulse: 0 };

    // HERD nodes: the city's own plus everything the player sited.
    this.herd = [];
    for (const p of cfg.preNodes || []) {
      const s = m.siteByLabel(p.label);
      if (s) this.addHerd(s, p.dir, p.sweep || 0, true);
    }
    if (this.run) for (const n of this.run.nodes) {
      const s = m.siteById(n.siteId);
      if (s && !this.herd.some((h) => h.site.id === s.id)) this.addHerd(s, n.dir, 0, false);
    }
    if (this.mode === 'attract' && this.herd.length < 8) {
      for (const label of ['Liberty Ave & Freedom St (NE)', 'Oak St & Unity St (SW)', 'Elm St & 1st St (NE)', 'Liberty Ave & Freedom St (SW)']) {
        const s = m.siteByLabel(label);
        if (s) this.addHerd(s, s.dirs[0], 0.4, true);
      }
    }

    // KNOCK doorbells.
    this.doorbells = [];
    m.doors.forEach((d, i) => {
      if (Math.hypot(d.x - home.x, d.y - home.y) < 6 * T) return;
      if (hash2(i, this.dayN, 31) < (cfg.doorbellRate || 0.2)) {
        this.doorbells.push({ x: d.x, y: d.y, angle: d.angle, ox: d.x + Math.cos(d.angle) * 4, oy: d.y + Math.sin(d.angle) * 4, meter: 0, cooldown: 0, triggered: 0, seed: i * 1.7, street: nearestStreet(d.x, d.y), num: 100 + ((i * 37) % 800) });
      }
    });

    // Pigeons.
    this.pigeons = (cfg.pigeons || []).map((k, i) => {
      const f = FLIGHTS[k];
      return { flight: f, s: i * 2.3, x: 0, y: 0, angle: 0, state: 'patrol', meter: 0, cooldown: 0, seed: i * 3.1, height: 26, dir: 1, target: null, timer: 0, cooTimer: 4 + i * 3 };
    });
    for (const p of this.pigeons) this.flightPos(p, 0);

    // Ambassadors.
    this.ambs = (cfg.ambassadors || []).map((k, i) => {
      const pts = ROUTES[k].map(([x, y]) => [x, y]);
      const loop = [];
      for (let j = 0; j < pts.length; j++) {
        const a = pts[j], b = pts[(j + 1) % pts.length];
        const seg = m.findPath(a[0], a[1], b[0], b[1]) || [];
        loop.push(...seg);
      }
      const start = loop[Math.floor(loop.length * (0.15 + i * 0.37)) % loop.length] || { x: pts[0][0] * T, y: pts[0][1] * T };
      return {
        x: start.x, y: start.y, angle: 0, loop, loopIdx: loop.indexOf(start), path: null, pathIdx: 0,
        state: 'patrol', meter: 0, timer: 0, look: 0, lookT: i * 2, walkPhase: 0, speedNorm: 0, target: null,
        lastSeen: null, unseen: 0, repath: 0, icon: null, iconT: 0, name: ['Ambassador Reed', 'Ambassador Voss', 'Ambassador Tran'][i % 3], radioT: 0,
      };
    });

    // Lamps that listen (Night 3).
    this.lamps = this.cfg.listening ? m.lights.filter((l) => l.kind === 'street' && !l.broken).map((l) => ({ l, cooldown: 0, pulse: 0 })) : [];

    // Evidence and objective.
    const done = new Set(this.run ? this.run.evidence : []);
    this.evidence = (cfg.evidence || []).filter((e) => !done.has(e.id)).map((e) => ({ ...e, px: e.x * T, py: e.y * T, taken: false }));
    const lm = m.landmarks[cfg.objective];
    this.objective = lm ? { x: lm.x, y: lm.y, name: lm.name } : null;
    this.objDone = false;
    this.jo = cfg.meeting ? { x: lm.x - 4, y: lm.y + 6, angle: Math.PI, walkPhase: 0, speedNorm: 0 } : null;

    // Rain.
    this.rain = [];
    for (let i = 0; i < 340; i++) this.rain.push({ x: Math.random(), y: Math.random(), l: 8 + Math.random() * 16, v: 0.9 + Math.random() * 0.6, a: 0.1 + Math.random() * 0.22 });

    // Camera start.
    if (this.mode === 'attract') {
      this.attractPath = [[20, 31], [46, 30], [62, 22], [80, 30], [70, 44], [44, 42], [25, 40]].map(([x, y]) => ({ x: x * T, y: y * T }));
      this.attractS = 0;
      this.cam.x = this.attractPath[0].x;
      this.cam.y = this.attractPath[0].y;
    } else {
      this.cam.x = this.player.x;
      this.cam.y = this.player.y;
    }
  }

  addHerd(site, dir, sweep, pre) {
    this.herd.push({ site, x: site.x, y: site.y, dir, angle: dir, sweep, pre, meter: 0, cooldown: 0, seed: this.herd.length * 1.9, ox: 0, oy: 0 });
  }

  // ---------- Lifecycle ----------
  start() {
    this.buildHud();
    input.capture = this.mode === 'play';
    audio.rain(1);
    audio.cityHum();
    audio.buzz();
    if (this.mode === 'play') {
      audio.playMusic('night');
      this.showIntro();
    }
    this.onVis = () => { if (document.hidden && this.mode === 'play' && !this.ended) this.pause(true); };
    document.addEventListener('visibilitychange', this.onVis);
  }

  stop() {
    input.capture = false;
    document.removeEventListener('visibilitychange', this.onVis);
    if (this.hud) this.hud.remove();
    audio.setLoopGain('buzz', 0);
    audio.setLoopGain('whine', 0);
    audio.setDetect(0);
  }

  // ---------- HUD ----------
  buildHud() {
    if (this.mode !== 'play') return;
    const hud = el('div', { class: 'hud', 'aria-live': 'polite' });
    this.hudEls = {
      clock: el('div', { class: 'hud-clock' }, '11:00 PM'),
      sub: el('div', { class: 'hud-sub' }, `${this.cfg.title} · Curfew 5:00 AM`),
      obj: el('div', { class: 'hud-obj-text' }, this.cfg.objectiveText),
      notes: el('div', { class: 'hud-notes' }),
      stance: el('div', { class: 'hud-stance' }, 'Walking'),
      expo: el('div', { class: 'hud-expo-fill' }),
      expoLabel: el('div', { class: 'hud-expo-label' }, 'Shadow'),
      phone: el('div', { class: 'hud-phone-state' }, 'Phone: in hand'),
      ping: el('div', { class: 'hud-ping-fill' }),
      trust: el('div', { class: 'hud-trust' }),
      prompt: el('div', { class: 'hud-prompt' }),
      snaps: el('div', { class: 'hud-snaps' }),
      hint: el('div', { class: 'hud-hint' }),
      evid: el('div', { class: 'hud-evid' }),
    };
    const h = this.hudEls;
    hud.append(
      el('div', { class: 'hud-tl' }, h.clock, h.sub),
      el('div', { class: 'hud-obj' }, el('span', { class: 'hud-obj-label' }, 'Objective'), h.obj, h.evid),
      h.notes,
      el('div', { class: 'hud-bl' }, h.stance, el('div', { class: 'hud-expo' }, el('div', { class: 'hud-expo-track' }, h.expo), h.expoLabel)),
      el('div', { class: 'hud-br' }, el('div', { class: 'hud-phone' }, el('div', { class: 'hud-ping' }, h.ping), h.phone), h.trust),
      h.prompt,
      h.snaps,
      h.hint,
    );
    if (this.dayN === 1) {
      const hints = [
        '<b>WASD</b> move · <b>Shift</b> sneak · <b>Space</b> run · <b>E</b> interact · <b>Q</b> drop or pick up phone · <b>M</b> map · <b>Esc</b> pause',
        '<span class="hc hc-red"></span>HERD cameras · <span class="hc hc-blue"></span>doorbells react to movement · <span class="hc hc-yel"></span>Ambassadors · Hold <b>Shift</b> in a hedge to hide',
        'Back alleys and yards are darker and less watched. Lit sidewalks make you easy to match.',
      ];
      hints.forEach((txt, i) => {
        setTimeout(() => { if (!this.hudEls) return; h.hint.innerHTML = txt; h.hint.classList.add('show'); }, 4500 + i * 9000);
        setTimeout(() => { if (this.hudEls) h.hint.classList.remove('show'); }, 4500 + i * 9000 + 8200);
      });
    }
    this.app.layer.append(hud);
    this.hud = hud;
    this.updateEvidenceHud();
    this.updateHud(true);
  }

  updateEvidenceHud() {
    if (!this.hudEls) return;
    const left = this.evidence.filter((e) => !e.taken).length;
    const total = this.evidence.length;
    this.hudEls.evid.textContent = total ? `Optional: photograph evidence (${total - left}/${total})` : '';
  }

  notify(title, body, kind = 'info') {
    if (this.mode !== 'play' || !this.hudEls) return;
    const n = el('div', { class: `note note-${kind}` }, el('div', { class: 'note-app' }, el('span', { class: 'note-dot' }), 'CivicConnect', el('span', { class: 'note-time' }, fmtClock(this.clock / NIGHT_SECONDS * 360))), el('div', { class: 'note-title' }, title), body ? el('div', { class: 'note-body' }, body) : null);
    this.hudEls.notes.prepend(n);
    requestAnimationFrame(() => n.classList.add('in'));
    while (this.hudEls.notes.children.length > 4) this.hudEls.notes.lastChild.remove();
    setTimeout(() => { n.classList.remove('in'); n.classList.add('out'); setTimeout(() => n.remove(), 500); }, 6500);
    if (kind !== 'quiet') audio.notify();
  }

  showIntro() {
    const card = el('div', { class: 'night-intro' },
      el('div', { class: 'ni-kicker' }, `${this.cfg.title} · ${['Monday', 'Tuesday', 'Wednesday'][this.dayN - 1] || ''}`),
      el('div', { class: 'ni-time' }, '11:00 PM'),
      el('div', { class: 'ni-obj' }, this.cfg.objectiveText),
      el('div', { class: 'ni-sub' }, 'Get there and back home before curfew. Every camera you sited today is switched on.'),
    );
    this.app.layer.append(card);
    requestAnimationFrame(() => card.classList.add('in'));
    setTimeout(() => { card.classList.add('out'); setTimeout(() => card.remove(), 900); }, 4200);
  }

  updateHud(force) {
    if (!this.hudEls) return;
    this.hudT = (this.hudT || 0) - 1;
    if (this.hudT > 0 && !force) return;
    this.hudT = 6;
    const h = this.hudEls;
    const mins = (this.clock / NIGHT_SECONDS) * 360;
    h.clock.textContent = fmtClock(mins);
    h.clock.classList.toggle('late', mins > 300);
    const p = this.player;
    h.stance.textContent = p.hidden ? 'Hidden' : p.mode === 'sneak' ? 'Sneaking' : p.mode === 'run' ? 'Running' : p.speedNorm > 0.1 ? 'Walking' : 'Standing';
    h.stance.dataset.mode = p.hidden ? 'hidden' : p.mode;
    const L = this.exposure ? this.exposure.L : 0;
    h.expo.style.width = `${Math.round(clamp(L, 0, 1) * 100)}%`;
    h.expoLabel.textContent = L > 0.62 ? 'Lit' : L > 0.3 ? 'Dim' : 'Shadow';
    h.phone.textContent = this.phone.onGround ? 'Phone: on the ground' : 'Phone: in hand';
    h.ping.style.width = `${Math.round((1 - this.phone.pingT / 30) * 100)}%`;
    if (this.run) h.trust.innerHTML = `Civic Trust <b>${this.run.trust}</b> <span>${trustLabel(this.run.trust)}</span>`;
    h.obj.textContent = this.objDone ? 'Get home to Harmony Court before curfew' : this.cfg.objectiveText;
  }

  setPrompt(text) {
    if (!this.hudEls) return;
    if (this._prompt === text) return;
    this._prompt = text;
    this.hudEls.prompt.innerHTML = text || '';
    this.hudEls.prompt.classList.toggle('show', !!text);
  }

  // ---------- Update ----------
  update(dt) {
    dt = Math.min(dt, 0.05);
    this.frameDt = dt;
    this.t += dt;
    this.flash = Math.max(0, this.flash - dt * 2.2);
    this.shake = Math.max(0, this.shake - dt * 10);
    if (this.mode === 'attract') {
      this.updateAttract(dt);
      return;
    }
    if (this.ended) { this.updateCamera(dt); return; }
    if (input.wasPressed('Escape', 'KeyP') && !this.modalOpen) { this.pause(true); return; }
    if (input.wasPressed('KeyM') && !this.modalOpen) { this.openMap(); return; }
    if (this.paused || this.modalOpen) return;

    this.clock += dt;
    this.updatePlayer(dt);
    this.computeExposure();
    this.updateHerd(dt);
    this.updateDoorbells(dt);
    this.updatePigeons(dt);
    this.updateAmbs(dt);
    this.updateLamps(dt);
    this.updatePhone(dt);
    this.updateInteract();
    this.updateCamera(dt);
    this.updateAudio(dt);
    this.updateHud();
    for (const r of this.rings) r.t += dt;
    this.rings = this.rings.filter((r) => r.t < r.life);
    if (this.clock >= NIGHT_SECONDS) this.endNight('curfew');
  }

  updateAttract(dt) {
    const path = this.attractPath;
    this.attractS += dt * 0.045;
    const n = path.length;
    const i = Math.floor(this.attractS) % n;
    const f = this.attractS % 1;
    const a = path[i], b = path[(i + 1) % n];
    const e = f * f * (3 - 2 * f);
    this.cam.x = lerp(a.x, b.x, e);
    this.cam.y = lerp(a.y, b.y, e);
    this.cam.zoom = this.baseZoom() * 0.92;
    for (const h of this.herd) h.angle = h.dir + Math.sin(this.t * 0.35 + h.seed) * h.sweep;
    this.updatePigeons(dt, true);
    for (const a2 of this.ambs) this.ambPatrol(a2, dt);
  }

  updatePlayer(dt) {
    const p = this.player;
    const ax = input.axis();
    const sneak = input.isDown('ShiftLeft', 'ShiftRight');
    const run = input.isDown('Space') && !sneak;
    p.mode = sneak ? 'sneak' : run ? 'run' : 'walk';
    const tile = this.map.tileAt(p.x, p.y);
    p.inHedge = tile === TL.HEDGE;
    let speed = SPEED[p.mode] * (p.inHedge ? 0.62 : 1);
    const moving = ax.x !== 0 || ax.y !== 0;
    const tvx = ax.x * speed, tvy = ax.y * speed;
    const k = 1 - Math.exp(-dt * (moving ? 14 : 18));
    p.vx = lerp(p.vx, tvx, k);
    p.vy = lerp(p.vy, tvy, k);
    const sp = Math.hypot(p.vx, p.vy);
    p.speed = sp;
    p.speedNorm = clamp(sp / SPEED.walk, 0, 1.4);
    if (moving) p.angle = approachAngle(p.angle, Math.atan2(ax.y, ax.x), dt * 14);
    const ox = p.x, oy = p.y;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    this.collide(p, PLAYER_R);
    this.collide(p, PLAYER_R);
    const moved = Math.hypot(p.x - ox, p.y - oy);
    p.walkPhase += moved * (p.mode === 'run' ? 0.16 : 0.2);
    p.hidden = p.inHedge && p.mode === 'sneak';
    // Footsteps make noise.
    p.stepDist += moved;
    const stride = p.mode === 'run' ? 40 : p.mode === 'sneak' ? 26 : 30;
    if (p.stepDist > stride) {
      p.stepDist = 0;
      const surface = tile === TL.GRASS || tile === TL.PARK ? 'grass' : tile === TL.HEDGE ? 'hedge' : 'hard';
      audio.step(p.mode, surface);
      const radius = p.mode === 'run' ? 220 : p.mode === 'sneak' ? 16 : (surface === 'hedge' ? 90 : 64);
      this.noise(p.x, p.y, radius, p.mode);
      if (p.mode === 'run' && this.map.tileAt(p.x, p.y) !== TL.GRASS && Math.random() < 0.6) this.splashes.push({ x: p.x + (Math.random() - 0.5) * 10, y: p.y + (Math.random() - 0.5) * 10, t: 0 });
    }
  }

  collide(e, r) {
    const m = this.map;
    const x0 = Math.floor((e.x - r) / T), x1 = Math.floor((e.x + r) / T);
    const y0 = Math.floor((e.y - r) / T), y1 = Math.floor((e.y + r) / T);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      if (!m.blocks(tx, ty, F_MOVE)) continue;
      const cx = clamp(e.x, tx * T, tx * T + T), cy = clamp(e.y, ty * T, ty * T + T);
      let dx = e.x - cx, dy = e.y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r * r) continue;
      if (d2 > 1e-6) {
        const d = Math.sqrt(d2);
        e.x += (dx / d) * (r - d);
        e.y += (dy / d) * (r - d);
      } else {
        // Centre inside the tile: push out the shortest way.
        const l = e.x - tx * T, rr = tx * T + T - e.x, u = e.y - ty * T, dd = ty * T + T - e.y;
        const mn = Math.min(l, rr, u, dd);
        if (mn === l) e.x = tx * T - r; else if (mn === rr) e.x = tx * T + T + r; else if (mn === u) e.y = ty * T - r; else e.y = ty * T + T + r;
      }
    }
  }

  lightAt(x, y) {
    const lb = this.lightBake;
    const gx = clamp(Math.floor(x / GRID), 0, lb.gw - 1), gy = clamp(Math.floor(y / GRID), 0, lb.gh - 1);
    let L = lb.grid[gy * lb.gw + gx];
    for (const a of this.ambs) {
      const d = Math.hypot(x - a.x, y - a.y);
      if (d < AMB.range && Math.abs(angleDiff(a.angle + a.look, Math.atan2(y - a.y, x - a.x))) < AMB.half && this.map.los(a.x, a.y, x, y, F_LOW)) L += 1.1 * (1 - d / AMB.range) + 0.25;
    }
    for (const d of this.doorbells) if (d.triggered > 0) {
      const dd = Math.hypot(x - d.x, y - d.y);
      if (dd < 100) L += 0.9 * (1 - dd / 100);
    }
    if (this.photoFlash > 0) L += 1.5;
    return L;
  }

  computeExposure() {
    const p = this.player;
    const L = this.lightAt(p.x, p.y);
    const stance = p.mode === 'sneak' ? 0.55 : p.mode === 'run' ? 1.35 : p.speedNorm < 0.1 ? 0.8 : 1;
    this.exposure = {
      L,
      human: (0.12 + 0.88 * Math.min(1, L)) * stance,
      ir: (0.56 + 0.44 * Math.min(1, L)) * stance,
      hidden: p.hidden,
    };
    this.underCanopy = this.map.trees.some((t) => !t.dark && Math.hypot(p.x - t.x, p.y - t.y) < t.r * 0.78);
  }

  inCone(ox, oy, ang, half, range, mask, x, y) {
    const dx = x - ox, dy = y - oy;
    const d = Math.hypot(dx, dy);
    if (d > range) return 0;
    if (Math.abs(angleDiff(ang, Math.atan2(dy, dx))) > half) return 0;
    if (!this.map.los(ox, oy, x, y, mask)) return 0;
    return d;
  }

  updateHerd(dt) {
    const p = this.player, ex = this.exposure;
    this.maxMeter = 0;
    this.alarmSources = [];
    for (const h of this.herd) {
      h.angle = h.dir + Math.sin(this.t * 0.35 + h.seed) * h.sweep;
      h.ox = h.x + Math.cos(h.angle) * HERD_OFFSET;
      h.oy = h.y + Math.sin(h.angle) * HERD_OFFSET;
      h.cooldown = Math.max(0, h.cooldown - dt);
      let seen = 0;
      if (!ex.hidden && h.cooldown <= 0) {
        const d = this.inCone(h.ox, h.oy, h.angle, HERD_HALF, HERD_RANGE, F_HIGH, p.x, p.y);
        if (d) seen = ex.ir * (1 - 0.55 * (d / HERD_RANGE) ** 2);
      }
      if (seen > 0) h.meter += dt * 1.9 * seen;
      else h.meter = Math.max(0, h.meter - dt * 0.5);
      if (h.meter > 0.02) this.alarmSources.push(h);
      if (h.meter >= 1) this.capture('herd', h);
      this.maxMeter = Math.max(this.maxMeter, h.meter);
    }
  }

  updateDoorbells(dt) {
    const p = this.player;
    for (const d of this.doorbells) {
      d.cooldown = Math.max(0, d.cooldown - dt);
      d.triggered = Math.max(0, d.triggered - dt);
      let seen = 0;
      const motion = p.speed > SPEED.sneak + 8;
      if (motion && !p.hidden && d.cooldown <= 0) {
        const dd = this.inCone(d.ox, d.oy, d.angle, 1.05, 150, F_LOW, p.x, p.y);
        if (dd) seen = p.mode === 'run' ? 1.6 : 1;
      }
      if (seen) d.meter += dt * 1.8 * seen;
      else d.meter = Math.max(0, d.meter - dt * 0.8);
      if (d.meter > 0.02) this.alarmSources.push(d);
      if (d.meter >= 1) this.capture('doorbell', d);
      this.maxMeter = Math.max(this.maxMeter, d.meter);
    }
  }

  flightPos(pg, dt) {
    const f = pg.flight;
    if (f.kind === 'circle') {
      pg.s += dt * f.speed;
      const a = pg.s;
      pg.tx = (f.cx + Math.cos(a) * f.r) * T;
      pg.ty = (f.cy + Math.sin(a) * f.r) * T;
    } else {
      const [a, b] = f.pts;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) * T;
      pg.s += dt * f.speed * pg.dir;
      if (pg.s > len) { pg.s = len; pg.dir = -1; }
      if (pg.s < 0) { pg.s = 0; pg.dir = 1; }
      const k = pg.s / len;
      pg.tx = lerp(a[0], b[0], k) * T;
      pg.ty = lerp(a[1], b[1], k) * T + Math.sin(pg.s / 60) * 40;
    }
    if (!pg.x && !pg.y) { pg.x = pg.tx; pg.y = pg.ty; }
  }

  updatePigeons(dt, attract = false) {
    const p = this.player, ex = this.exposure;
    for (const pg of this.pigeons) {
      pg.cooldown = Math.max(0, pg.cooldown - dt);
      pg.height = 26 + Math.sin(this.t * 1.7 + pg.seed) * 4;
      let goal;
      if (pg.state === 'track' && pg.target) {
        pg.timer -= dt;
        const a = this.t * 1.8 + pg.seed;
        goal = { x: pg.target.x + Math.cos(a) * 34, y: pg.target.y + Math.sin(a) * 34 };
        if (pg.timer <= 0) { pg.state = 'patrol'; pg.target = null; }
      } else {
        this.flightPos(pg, dt);
        goal = { x: pg.tx, y: pg.ty };
      }
      const dx = goal.x - pg.x, dy = goal.y - pg.y;
      const d = Math.hypot(dx, dy);
      const sp = pg.state === 'track' ? 120 : 90;
      if (d > 1) {
        const mv = Math.min(d, sp * dt * (d > 80 ? 1.4 : 1));
        pg.x += (dx / d) * mv;
        pg.y += (dy / d) * mv;
        pg.angle = approachAngle(pg.angle, Math.atan2(dy, dx), dt * 5);
      }
      pg.cooTimer -= dt;
      if (pg.cooTimer <= 0) {
        pg.cooTimer = 7 + Math.random() * 8;
        if (!attract && Math.hypot(pg.x - p.x, pg.y - p.y) < 420) audio.coo();
      }
      if (attract) continue;
      // Downward camera footprint ahead of the bird.
      const fx = pg.x + Math.cos(pg.angle) * 34, fy = pg.y + Math.sin(pg.angle) * 34;
      pg.fx = fx; pg.fy = fy;
      let seen = 0;
      if (!ex.hidden && !this.underCanopy && pg.cooldown <= 0) {
        const dd = Math.hypot(p.x - fx, p.y - fy);
        if (dd < 70) seen = (0.38 + 0.62 * Math.min(1, ex.L)) * (p.mode === 'sneak' ? 0.6 : p.mode === 'run' ? 1.3 : 1) * (1 - 0.4 * dd / 70);
      }
      if (seen) pg.meter += dt * 1.1 * seen;
      else pg.meter = Math.max(0, pg.meter - dt * 0.5);
      if (pg.meter > 0.02) this.alarmSources.push(pg);
      if (pg.meter >= 1) this.capture('pigeon', pg);
      this.maxMeter = Math.max(this.maxMeter, pg.meter);
    }
  }

  // ---------- Ambassadors ----------
  ambSees(a) {
    const p = this.player, ex = this.exposure;
    const d = Math.hypot(p.x - a.x, p.y - a.y);
    if (ex.hidden) return d < 26 && this.map.los(a.x, a.y, p.x, p.y, F_LOW) ? 1.5 : 0;
    if (d < AMB.near && this.map.los(a.x, a.y, p.x, p.y, F_LOW)) return 2.2;
    const dd = this.inCone(a.x, a.y, a.angle + a.look, AMB.half, AMB.range, F_LOW, p.x, p.y);
    if (!dd) return 0;
    return ex.human * (1 - 0.45 * (dd / AMB.range));
  }

  followPath(a, speed, dt) {
    if (!a.path || a.pathIdx >= a.path.length) return true;
    const tgt = a.path[a.pathIdx];
    const dx = tgt.x - a.x, dy = tgt.y - a.y;
    const d = Math.hypot(dx, dy);
    if (d < 6) { a.pathIdx++; return a.pathIdx >= a.path.length; }
    const mv = Math.min(d, speed * dt);
    a.x += (dx / d) * mv;
    a.y += (dy / d) * mv;
    a.angle = approachAngle(a.angle, Math.atan2(dy, dx), dt * 6);
    a.walkPhase += mv * 0.2;
    a.speedNorm = speed / SPEED.walk;
    return false;
  }

  ambPatrol(a, dt) {
    if (!a.loop.length) return;
    const tgt = a.loop[a.loopIdx];
    const dx = tgt.x - a.x, dy = tgt.y - a.y;
    const d = Math.hypot(dx, dy);
    if (d < 6) { a.loopIdx = (a.loopIdx + 1) % a.loop.length; return; }
    const mv = Math.min(d, AMB.walk * dt);
    a.x += (dx / d) * mv;
    a.y += (dy / d) * mv;
    a.angle = approachAngle(a.angle, Math.atan2(dy, dx), dt * 5);
    a.walkPhase += mv * 0.2;
    a.speedNorm = 0.7;
    a.lookT += dt;
    a.look = Math.sin(a.lookT * 0.9) * 0.35;
  }

  goTo(a, x, y) {
    const path = this.map.findPath(Math.floor(a.x / T), Math.floor(a.y / T), Math.floor(x / T), Math.floor(y / T));
    a.path = path || [{ x, y }];
    if (a.path.length) a.path[a.path.length - 1] = { x, y };
    a.pathIdx = 0;
  }

  dispatch(x, y, reason, exclude = null) {
    let best = null, bd = Infinity;
    for (const a of this.ambs) {
      if (a === exclude || a.state === 'chase') continue;
      const d = Math.hypot(a.x - x, a.y - y);
      if (d < bd) { bd = d; best = a; }
    }
    if (!best || bd > 1500) return null;
    best.state = 'investigate';
    best.target = { x, y };
    best.timer = 0;
    this.goTo(best, x, y);
    this.setIcon(best, '?');
    if (bd < 700) audio.radio();
    if (reason) this.notify(`${best.name} dispatched`, reason, 'quiet');
    return best;
  }

  setIcon(a, icon) { a.icon = icon; a.iconT = 2.2; }

  updateAmbs(dt) {
    const p = this.player;
    for (const a of this.ambs) {
      a.iconT = Math.max(0, a.iconT - dt);
      const sees = this.ambSees(a);
      if (sees > 0) {
        a.meter = Math.min(1.2, a.meter + dt * 1.35 * sees);
        a.lastSeen = { x: p.x, y: p.y };
        a.unseen = 0;
      } else {
        a.unseen += dt;
        if (a.state !== 'chase') a.meter = Math.max(0, a.meter - dt * 0.35);
      }
      if (a.meter > 0.02 && a.state !== 'chase') this.alarmSources.push(a);
      this.maxMeter = Math.max(this.maxMeter, a.state === 'chase' ? 1 : a.meter);

      if (a.state !== 'chase' && a.meter >= 1) {
        a.state = 'chase';
        this.setIcon(a, '!');
        audio.alert();
        audio.radio();
        audio.playMusic('chase');
        this.notify('Community Conversation requested', `${a.name} would like a word with you.`, 'alert');
        this.flags++;
        this.personOfInterest = true;
        a.repath = 0;
      }

      switch (a.state) {
        case 'patrol':
          this.ambPatrol(a, dt);
          if (a.meter > 0.3) { a.state = 'suspicious'; a.timer = 0; this.setIcon(a, '?'); }
          break;
        case 'suspicious': {
          a.speedNorm = 0;
          if (a.lastSeen) a.angle = approachAngle(a.angle, Math.atan2(a.lastSeen.y - a.y, a.lastSeen.x - a.x), dt * 4);
          a.look = lerp(a.look, 0, dt * 4);
          if (a.meter <= 0.05) { a.timer += dt; if (a.timer > 1.2) { a.state = 'investigate'; a.target = a.lastSeen; this.goTo(a, a.lastSeen.x, a.lastSeen.y); } }
          break;
        }
        case 'investigate': {
          a.look = Math.sin(this.t * 2) * 0.2;
          const arrived = this.followPath(a, AMB.fast, dt);
          if (arrived) { a.state = 'search'; a.timer = 4.5; }
          break;
        }
        case 'search':
          a.speedNorm = 0;
          a.timer -= dt;
          a.look = Math.sin(this.t * 1.6) * 1.1;
          if (a.timer <= 0) this.returnToPatrol(a);
          break;
        case 'return': {
          const arrived = this.followPath(a, AMB.walk, dt);
          if (arrived) { a.state = 'patrol'; a.path = null; }
          if (a.meter > 0.3) { a.state = 'suspicious'; a.timer = 0; this.setIcon(a, '?'); }
          break;
        }
        case 'chase': {
          a.look = 0;
          a.repath -= dt;
          const d = Math.hypot(p.x - a.x, p.y - a.y);
          if (sees > 0 && d < 160 && this.map.los(a.x, a.y, p.x, p.y, F_LOW)) {
            const mv = AMB.chase * dt;
            a.x += ((p.x - a.x) / d) * mv;
            a.y += ((p.y - a.y) / d) * mv;
            this.collide(a, 9);
            a.angle = approachAngle(a.angle, Math.atan2(p.y - a.y, p.x - a.x), dt * 8);
            a.walkPhase += mv * 0.16;
            a.speedNorm = 1.4;
          } else {
            if (a.repath <= 0 && a.lastSeen) { this.goTo(a, a.lastSeen.x, a.lastSeen.y); a.repath = 0.45; }
            this.followPath(a, AMB.chase * 0.92, dt);
          }
          if (d < 20) { this.caught(a); return; }
          if (a.unseen > 3.2) {
            a.state = 'search';
            a.timer = 6;
            a.meter = 0.5;
            this.setIcon(a, '?');
            if (!this.ambs.some((o) => o.state === 'chase')) audio.playMusic('night');
            this.notify('Conversation postponed', 'Ambassador lost visual. Your patience is appreciated.', 'quiet');
          }
          break;
        }
        default:
          break;
      }
    }
  }

  returnToPatrol(a) {
    let bi = 0, bd = Infinity;
    a.loop.forEach((pt, i) => { const d = Math.hypot(pt.x - a.x, pt.y - a.y); if (d < bd) { bd = d; bi = i; } });
    a.loopIdx = bi;
    a.state = 'return';
    a.meter = 0;
    const pt = a.loop[bi];
    if (pt) this.goTo(a, pt.x, pt.y);
  }

  // ---------- Noise, lamps, phone ----------
  noise(x, y, radius, kind) {
    if (radius < 20) return;
    for (const a of this.ambs) {
      if (a.state === 'chase') continue;
      const d = Math.hypot(a.x - x, a.y - y);
      if (d > radius) continue;
      if (kind === 'run') {
        if (a.state !== 'investigate') {
          a.state = 'investigate';
          a.target = { x, y };
          this.goTo(a, x, y);
          this.setIcon(a, '?');
        }
      } else {
        a.meter = Math.min(0.9, a.meter + 0.18);
        a.lastSeen = { x, y };
      }
    }
    if (kind === 'run') {
      for (const pg of this.pigeons) {
        if (pg.state === 'track') continue;
        if (Math.hypot(pg.x - x, pg.y - y) < 230) { pg.state = 'track'; pg.target = { x, y }; pg.timer = 3.5; }
      }
      for (const lp of this.lamps) {
        if (lp.cooldown > 0) continue;
        if (Math.hypot(lp.l.x - x, lp.l.y - y) < 150) {
          lp.cooldown = 7;
          lp.pulse = 1.2;
          this.report.audio++;
          applyDelta(this.run, { trust: -PENALTY.audio, text: 'Ambient Awareness: running detected' });
          audio.audioFlag();
          this.notify('Ambient Awareness', `Elevated footstep cadence near ${nearestStreet(lp.l.x, lp.l.y)}. Clip retained.`, 'warn');
          this.personOfInterest = true;
          this.dispatch(lp.l.x, lp.l.y, null);
          break;
        }
      }
    }
  }

  updateLamps(dt) {
    for (const lp of this.lamps) { lp.cooldown = Math.max(0, lp.cooldown - dt); lp.pulse = Math.max(0, lp.pulse - dt); }
  }

  updatePhone(dt) {
    const ph = this.phone, p = this.player;
    ph.pulse = Math.max(0, ph.pulse - dt);
    ph.pingT -= dt;
    if (ph.pingT <= 0) {
      ph.pingT = 30;
      ph.pulse = 1;
      const x = ph.onGround ? ph.x : p.x, y = ph.onGround ? ph.y : p.y;
      this.rings.push({ x, y, t: 0, life: 1.6, color: [120, 200, 255] });
      audio.ping();
      this.report.pings++;
      if (this.run) this.run.stats.pings++;
      if (this.personOfInterest) {
        const a = this.dispatch(x, y, null);
        this.notify('Find My Citizen', a ? `Your location was shared with ${a.name}. Stay where you are!` : 'Your location was shared with 3 partners.', 'warn');
      } else if (!this.firstPingShown) {
        this.firstPingShown = true;
        this.notify('Find My Citizen', 'Your location is shared with 3 trusted partners every 30 seconds. It only matters once they are interested in you.', 'quiet');
      }
    }
    if (input.wasPressed('KeyQ')) {
      if (!ph.onGround) {
        ph.onGround = true;
        ph.x = p.x + Math.cos(p.angle) * 10;
        ph.y = p.y + Math.sin(p.angle) * 10;
        p.hasPhone = false;
        audio.click();
        this.notify('Device left unattended', 'Your phone will keep sharing its location from here.', 'quiet');
      } else if (Math.hypot(ph.x - p.x, ph.y - p.y) < 34) {
        ph.onGround = false;
        p.hasPhone = true;
        audio.pickup();
      } else {
        this.notify('Your phone is not here', `It is about ${Math.round(Math.hypot(ph.x - p.x, ph.y - p.y) / T * 1.5)} m away, still pinging.`, 'quiet');
      }
    }
    this.photoFlash = Math.max(0, (this.photoFlash || 0) - dt);
  }

  // ---------- Interaction ----------
  updateInteract() {
    const p = this.player;
    let prompt = null, action = null;
    if (this.objective && !this.objDone) {
      const d = Math.hypot(p.x - this.objective.x, p.y - this.objective.y);
      if (d < 40) {
        prompt = this.cfg.meeting ? '<b>E</b> Talk to Jo' : '<b>E</b> Search the bin';
        action = () => this.takeObjective();
      }
    }
    if (!action) for (const e of this.evidence) {
      if (e.taken) continue;
      if (Math.hypot(p.x - e.px, p.y - e.py) < 36) {
        prompt = p.hasPhone ? '<b>E</b> Photograph this' : 'You need your phone to photograph this';
        action = p.hasPhone ? () => this.photograph(e) : null;
        break;
      }
    }
    const home = this.map.landmarks.home;
    const dHome = Math.hypot(p.x - home.x, p.y - home.y);
    if (dHome > 110) this.leftHome = true;
    if (!action && dHome < 34 && this.leftHome) {
      prompt = this.objDone ? '<b>E</b> Go inside and sleep' : '<b>E</b> Go back inside (Jo is still waiting)';
      if (this.phone.onGround) prompt += ' · your phone is still out there';
      action = () => this.tryHome();
    }
    if (!action && this.phone.onGround && Math.hypot(p.x - this.phone.x, p.y - this.phone.y) < 34) prompt = '<b>Q</b> Pick up your phone';
    this.setPrompt(prompt);
    if (action && input.wasPressed('KeyE', 'Enter')) action();
  }

  takeObjective() {
    audio.pickup();
    if (this.cfg.meeting) { this.meeting(); return; }
    this.objDone = true;
    applyDelta(this.run, { humanity: 10, text: this.cfg.pickup.title });
    this.openNote(this.cfg.pickup.title, this.cfg.pickup.text);
  }

  meeting() {
    const lines = JO_MEETING.slice();
    if (this.player.hasPhone) lines[0] = { who: 'Jo', text: 'You came. Is that your phone? It already told them where you are. Never mind. We’re here now.' };
    const body = el('div', { class: 'dialogue' });
    const card = this.openModal(el('div', { class: 'note-card dialogue-card' }, el('div', { class: 'note-kicker' }, 'Old Print Works, loading dock'), body));
    let i = 0;
    const next = () => {
      if (i < lines.length) {
        body.append(el('p', { class: 'dl' }, el('b', {}, `${lines[i].who}: `), lines[i].text));
        i++;
        audio.click();
        if (i === lines.length) choices();
      }
    };
    const choices = () => {
      const row = el('div', { class: 'choice-row' },
        el('button', { class: 'btn btn-primary', onclick: () => finish(true) }, 'Give Jo the USB stick'),
        el('button', { class: 'btn', onclick: () => finish(false) }, 'Keep it. Walk away.'),
      );
      body.append(row);
      row.querySelector('button').focus();
    };
    const finish = (gave) => {
      this.run.choices.gaveDrive = gave;
      this.run.joMet = true;
      if (this.player.hasPhone) applyDelta(this.run, { trust: -30, text: 'Location record: Old Print Works, 3:02 AM' });
      applyDelta(this.run, { humanity: gave ? 18 : -10, text: gave ? 'You gave Jo the drive' : 'You kept the drive' });
      this.objDone = true;
      body.append(el('p', { class: 'dl' }, el('b', {}, 'Jo: '), gave ? 'Thank you. Now go home. Walk, don’t run.' : 'Okay. I understand. Go home, Sam.'));
      const btn = el('button', { class: 'btn btn-primary', onclick: () => this.closeModal(card) }, 'Leave');
      body.querySelector('.choice-row').replaceWith(btn);
      btn.focus();
    };
    for (let k = 0; k < lines.length; k++) setTimeout(next, 200 + k * 1500);
  }

  photograph(e) {
    e.taken = true;
    this.photoFlash = 0.25;
    this.flash = Math.max(this.flash, 0.5);
    audio.phoneFlash();
    this.rings.push({ x: this.player.x, y: this.player.y, t: 0, life: 0.6, color: [255, 255, 255] });
    // The flash is bright: anything watching that spot sees it.
    for (const h of this.herd) if (this.inCone(h.ox, h.oy, h.angle, HERD_HALF, HERD_RANGE, F_HIGH, e.px, e.py)) h.meter += 0.7;
    for (const a of this.ambs) if (Math.hypot(a.x - e.px, a.y - e.py) < 320 && this.map.los(a.x, a.y, e.px, e.py, F_LOW)) { a.meter = Math.max(a.meter, 0.6); a.lastSeen = { x: e.px, y: e.py }; }
    this.report.evidence.push(e.id);
    this.run.evidence.push(e.id);
    applyDelta(this.run, { humanity: 8, text: 'Evidence photographed' });
    this.updateEvidenceHud();
    this.openNote('Evidence saved to a hidden album', e.text, 'evidence');
  }

  tryHome() {
    if (this.objDone) { this.endNight('home'); return; }
    const card = this.openModal(el('div', { class: 'note-card' },
      el('div', { class: 'note-kicker' }, 'Harmony Court, Apt 3B'),
      el('p', {}, 'Go to bed now? Jo is still waiting for you out there.'),
      el('div', { class: 'choice-row' },
        el('button', { class: 'btn', onclick: () => { this.closeModal(card); this.endNight('home'); } }, 'Go to bed'),
        el('button', { class: 'btn btn-primary', onclick: () => this.closeModal(card) }, 'Stay out'),
      )));
    card.querySelector('.btn-primary').focus();
  }

  // ---------- Captures and failure ----------
  capture(kind, src) {
    src.meter = 0;
    src.cooldown = kind === 'doorbell' ? 10 : 6;
    this.report[kind]++;
    this.flags++;
    this.personOfInterest = true;
    if (this.run) this.run.stats.captures++;
    const text = {
      herd: 'HERD Node: pedestrian match',
      pigeon: 'Avian Wellness: subject observed',
      doorbell: 'KNOCK doorbell: motion clip shared',
    }[kind];
    applyDelta(this.run, { trust: -PENALTY[kind], text });
    this.flash = this.app.settings.reducedMotion ? 0.35 : 1;
    this.shake = this.app.settings.reducedMotion ? 0 : 5;
    audio.shutter();
    if (kind === 'doorbell') {
      src.triggered = 8;
      audio.doorbellChime();
      this.notify(`KNOCK: Motion at ${src.num} ${src.street}`, 'Clip shared with 14 Community Safety Partners. Neighbors are commenting.', 'warn');
    } else if (kind === 'herd') {
      this.notify('HERD: you were seen', `${src.site.label}. Match confidence ${88 + Math.floor(Math.random() * 11)}%. Have a safe night!`, 'warn');
    } else {
      src.state = 'track';
      src.target = { x: this.player.x, y: this.player.y };
      src.timer = 4;
      this.notify('Avian Wellness Program', 'A healthy local bird is taking an interest in you.', 'warn');
    }
    this.pendingSnap = kind;
    const sx = kind === 'herd' ? src.ox : src.x, sy = kind === 'herd' ? src.oy : src.y;
    this.rings.push({ x: sx, y: sy, t: 0, life: 0.8, color: [255, 80, 70] });
    this.dispatch(this.player.x, this.player.y, kind === 'herd' ? `Responding to ${src.site.label}.` : 'Responding to a community report.');
  }

  caught(a) {
    if (this.ended) return;
    this.report.caught = true;
    applyDelta(this.run, { trust: -PENALTY.caught, text: 'Community Conversation (detained)' });
    if (this.run) this.run.stats.caught++;
    audio.caughtHit();
    this.flash = 0.8;
    this.endNight('caught', a);
  }

  // ---------- Modals ----------
  openModal(content) {
    this.modalOpen = true;
    input.clear();
    const wrap = el('div', { class: 'modal-wrap night-modal' }, content);
    this.app.layer.append(wrap);
    requestAnimationFrame(() => wrap.classList.add('in'));
    return wrap;
  }

  closeModal(wrap) {
    wrap.classList.remove('in');
    setTimeout(() => wrap.remove(), 250);
    this.modalOpen = false;
    input.clear();
  }

  openNote(title, text, kind = 'note') {
    const btn = el('button', { class: 'btn btn-primary' }, kind === 'evidence' ? 'Put the phone away' : 'Fold it up');
    const card = this.openModal(el('div', { class: `note-card ${kind === 'evidence' ? 'evidence-card' : 'paper-card'}` },
      el('div', { class: 'note-kicker' }, title),
      el('div', { class: 'note-text' }, text),
      btn));
    btn.addEventListener('click', () => this.closeModal(card));
    setTimeout(() => btn.focus(), 50);
  }

  pause(on) {
    if (!on) return;
    this.paused = true;
    const card = this.openModal(el('div', { class: 'note-card pause-card' },
      el('div', { class: 'note-kicker' }, 'Paused'),
      el('div', { class: 'pause-title' }, this.cfg.title),
      el('ul', { class: 'controls-list' },
        el('li', {}, el('b', {}, 'WASD / Arrows'), ' Move'),
        el('li', {}, el('b', {}, 'Shift'), ' Sneak (hide inside hedges)'),
        el('li', {}, el('b', {}, 'Space'), ' Run (loud)'),
        el('li', {}, el('b', {}, 'E'), ' Interact / photograph'),
        el('li', {}, el('b', {}, 'Q'), ' Drop or pick up your phone (it pings every 30s)'),
        el('li', {}, el('b', {}, 'M'), ' Map')),
      el('div', { class: 'choice-row' },
        el('button', { class: 'btn btn-primary', onclick: () => resume() }, 'Resume'),
        el('button', { class: 'btn', onclick: () => this.app.openSettings() }, 'Settings'),
        el('button', { class: 'btn', onclick: () => { resume(); this.app.toTitle(); } }, 'Quit to title'))));
    setTimeout(() => card.querySelector('.btn-primary').focus(), 50);
    const onKey = (e) => {
      if ((e.code === 'Escape' || e.code === 'KeyP') && this.paused) { e.preventDefault(); resume(); }
    };
    const resume = () => {
      window.removeEventListener('keydown', onKey);
      this.closeModal(card);
      this.paused = false;
    };
    setTimeout(() => window.addEventListener('keydown', onKey), 100);
  }

  openMap() {
    const s = 9;
    const c = el('canvas', { class: 'map-canvas', width: W * s, height: H * s });
    const g = c.getContext('2d');
    drawGIS(g, this.map, s, {});
    for (const h of this.herd) drawConeGIS(g, this.map, s, h.site, h.dir, { fill: h.pre ? 'rgba(120,120,120,0.22)' : 'rgba(200,40,40,0.22)', stroke: h.pre ? 'rgba(90,90,90,0.5)' : 'rgba(180,40,40,0.6)' });
    for (const h of this.herd) drawPin(g, (h.x / T) * s, (h.y / T) * s, s, { color: h.pre ? '#666' : '#b3261e' });
    const home = this.map.landmarks.home;
    drawPin(g, (home.x / T) * s, (home.y / T) * s, s, { color: '#2e6b3e', label: 'H', r: 0.9 });
    if (this.objective && !this.objDone) drawPin(g, (this.objective.x / T) * s, (this.objective.y / T) * s, s, { color: '#c98a00', label: '!', r: 0.9 });
    if (this.phone.onGround) drawPin(g, (this.phone.x / T) * s, (this.phone.y / T) * s, s, { color: '#2a7ab8', r: 0.5 });
    drawPin(g, (this.player.x / T) * s, (this.player.y / T) * s, s, { color: '#111', ring: '#ffd866', r: 0.75 });
    const close = el('button', { class: 'btn btn-primary' }, 'Close map');
    const card = this.openModal(el('div', { class: 'note-card map-card' },
      el('div', { class: 'map-head' }, el('div', { class: 'note-kicker' }, 'Ward 9 · your memory of today’s siting map'), el('div', { class: 'map-legend' },
        el('span', { class: 'lg lg-you' }, 'You'), el('span', { class: 'lg lg-home' }, 'Home'), el('span', { class: 'lg lg-obj' }, 'Objective'), el('span', { class: 'lg lg-mine' }, 'Your HERD nodes'), el('span', { class: 'lg lg-pre' }, 'City HERD nodes'))),
      el('div', { class: 'map-scroll' }, c),
      el('p', { class: 'map-note' }, 'Not shown: doorbells, pigeons, Ambassadors. They don’t file siting reports.'),
      close));
    const onKey = (e) => { if (e.code === 'KeyM' || e.code === 'Escape') { e.preventDefault(); done(); } };
    const done = () => { window.removeEventListener('keydown', onKey); this.closeModal(card); };
    close.addEventListener('click', done);
    setTimeout(() => { window.addEventListener('keydown', onKey); close.focus(); }, 50);
  }

  endNight(result, by = null) {
    if (this.ended) return;
    this.ended = true;
    this.setPrompt(null);
    const r = this.run;
    if (result === 'curfew') applyDelta(r, { trust: -PENALTY.curfew, text: 'Curfew violation: escorted home' });
    if (this.phone.onGround) applyDelta(r, { trust: -PENALTY.phone, text: 'Device separation event' });
    if (!this.objDone) applyDelta(r, { humanity: -15, text: 'You never reached Jo' });
    audio.playMusic('night');
    const title = { home: 'Nightly Activity Summary', curfew: 'Curfew Violation Notice', caught: 'Community Conversation Summary' }[result];
    const lead = {
      home: 'You slept for three hours. The Department thanks you for resting responsibly.',
      curfew: 'At 5:00 AM an Ambassador found you outside and walked you home. He did most of the talking.',
      caught: `${by ? by.name : 'An Ambassador'} asked you where you were going. You said “nowhere.” This answer has been recorded.`,
    }[result];
    const rows = [
      ['HERD pedestrian matches', this.report.herd],
      ['Doorbell clips shared', this.report.doorbell],
      ['Avian observations', this.report.pigeon],
      ['Ambient Awareness events', this.report.audio],
      ['Location pings logged', this.report.pings],
    ];
    const dT = r.trust - this.report.trust0, dH = r.humanity - this.report.hum0;
    const delay = result === 'caught' ? 1400 : 600;
    setTimeout(() => {
      const card = el('div', { class: 'report-card' },
        el('div', { class: 'report-head' }, el('div', { class: 'report-seal-svg', html: sealSVG(44, 'rpt') }), el('div', {}, el('div', { class: 'report-dept' }, 'Department of Public Affairs'), el('div', { class: 'report-title' }, title))),
        el('p', { class: 'report-lead' }, lead),
        el('table', { class: 'report-table' }, ...rows.map(([k, v]) => el('tr', {}, el('td', {}, k), el('td', {}, String(v))))),
        el('div', { class: 'report-deltas' },
          el('div', {}, el('span', {}, 'Civic Trust Score'), el('b', { class: dT < 0 ? 'neg' : 'pos' }, `${r.trust} (${dT >= 0 ? '+' : ''}${dT})`)),
          el('div', { class: 'hum' }, el('span', {}, 'Something else'), el('b', { class: dH < 0 ? 'neg' : 'pos' }, dH >= 0 ? `+${dH}` : `${dH}`))),
        el('p', { class: 'report-foot' }, NIGHT_REPORT_LINES[this.dayN % NIGHT_REPORT_LINES.length]),
        el('button', { class: 'btn btn-primary', onclick: () => { wrap.remove(); this.app.onNightEnd(result, this.report); } }, 'Morning'));
      const wrap = el('div', { class: 'modal-wrap report-wrap' }, card);
      this.app.layer.append(wrap);
      requestAnimationFrame(() => wrap.classList.add('in'));
      setTimeout(() => card.querySelector('button').focus(), 60);
    }, delay);
  }

  // ---------- Camera & audio ----------
  baseZoom() {
    const ch = this.app.h;
    const cw = this.app.w;
    return clamp(Math.min(ch / 610, cw / 1020), 0.7, 2.6);
  }

  updateCamera(dt) {
    const p = this.player;
    const look = 0.42;
    const tx = p.x + p.vx * look, ty = p.y + p.vy * look;
    const k = 1 - Math.exp(-dt * 4.5);
    this.cam.x = lerp(this.cam.x, tx, k);
    this.cam.y = lerp(this.cam.y, ty, k);
    const zt = this.baseZoom() * (p.mode === 'run' ? 0.93 : p.mode === 'sneak' ? 1.04 : 1);
    this.cam.zoom = lerp(this.cam.zoom || zt, zt, 1 - Math.exp(-dt * 2));
  }

  updateAudio() {
    const p = this.player;
    let near = Infinity;
    for (const l of this.map.lights) {
      if (l.kind !== 'street' || l.broken) continue;
      const d = Math.hypot(l.x - p.x, l.y - p.y);
      if (d < near) near = d;
    }
    audio.setLoopGain('buzz', near < 140 ? 0.03 * (1 - near / 140) : 0);
    let pg = Infinity;
    for (const b of this.pigeons) pg = Math.min(pg, Math.hypot(b.x - p.x, b.y - p.y));
    audio.setLoopGain('whine', pg < 260 ? 0.018 * (1 - pg / 260) : 0);
    audio.setDetect(this.maxMeter || 0);
  }

  // ---------- Render ----------
  render() {
    const app = this.app;
    const g = app.ctx;
    const cw = app.w, ch = app.h, dpr = app.dpr;
    const z = this.cam.zoom || this.baseZoom();
    let cx = this.cam.x, cy = this.cam.y;
    if (this.shake > 0) { cx += (Math.random() - 0.5) * this.shake * 2; cy += (Math.random() - 0.5) * this.shake * 2; }
    const vw = cw / z, vh = ch / z;
    cx = clamp(cx, vw / 2, W * T - vw / 2);
    cy = clamp(cy, vh / 2, H * T - vh / 2);
    const vx = cx - vw / 2, vy = cy - vh / 2;
    this.view = { x: vx, y: vy, w: vw, h: vh, z };

    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#050608';
    g.fillRect(0, 0, cw, ch);
    g.setTransform(dpr * z, 0, 0, dpr * z, -vx * dpr * z, -vy * dpr * z);
    g.imageSmoothingEnabled = true;
    // Ground.
    const sx = Math.max(0, Math.floor(vx)), sy = Math.max(0, Math.floor(vy));
    const sw = Math.min(W * T - sx, Math.ceil(vw) + 2), sh = Math.min(H * T - sy, Math.ceil(vh) + 2);
    g.drawImage(this.art.ground, sx, sy, sw, sh, sx, sy, sw, sh);
    const inView = (x, y, m = 60) => x > vx - m && x < vx + vw + m && y > vy - m && y < vy + vh + m;

    // Splashes.
    for (const s of this.splashes) s.t += this.frameDt || 1 / 60;
    this.splashes = this.splashes.filter((s) => s.t < 0.4);
    g.strokeStyle = 'rgba(190,210,230,0.35)';
    for (const s of this.splashes) { g.beginPath(); g.ellipse(s.x, s.y, 3 + s.t * 18, 1.5 + s.t * 8, 0, 0, Math.PI * 2); g.stroke(); }
    // Ambient rain ripples.
    if (Math.random() < 0.9) this.splashes.push({ x: vx + Math.random() * vw, y: vy + Math.random() * vh, t: 0.1 });

    // Ground-level actors.
    for (const d of this.doorbells) if (inView(d.x, d.y)) drawDoorbell(g, d, this.t);
    if (this.phone.onGround) drawPhoneOnGround(g, this.phone, this.t);
    for (const e of this.evidence) if (!e.taken && inView(e.px, e.py)) this.drawGlint(g, e.px, e.py);
    if (this.jo) drawPerson(g, this.jo, { body: '#2f4a3e', bodyLight: '#3e5f50', hair: '#5a3a22', legs: '#1d1f24' });
    for (const a of this.ambs) if (inView(a.x, a.y)) drawAmbassador(g, a);
    if (this.mode === 'play') drawPlayer(g, this.player, this.t);
    for (const h of this.herd) if (inView(h.x, h.y)) drawHerdPole(g, h, this.t);
    // Canopies.
    for (const t of this.map.trees) {
      if (!inView(t.x, t.y, t.r + 20)) continue;
      const spr = this.art.treeSprite(t);
      const under = this.mode === 'play' && Math.hypot(this.player.x - t.x, this.player.y - t.y) < t.r * 0.8;
      g.globalAlpha = under ? 0.55 : 1;
      g.drawImage(spr, t.x - spr.width / 2, t.y - spr.height / 2);
      g.globalAlpha = 1;
    }
    this.drawCanopy(g, inView);

    // Lighting.
    this.renderLighting(g, vx, vy, vw, vh, z);

    // Pigeons fly above the street light, so they are drawn after it, dimmed to sit in the night.
    g.setTransform(dpr * z, 0, 0, dpr * z, -vx * dpr * z, -vy * dpr * z);
    if (this.pigeons.length) {
      g.save();
      g.filter = 'brightness(0.62) saturate(0.8)';
      for (const pg of this.pigeons) if (inView(pg.x, pg.y)) drawPigeon(g, pg, this.t);
      g.restore();
    }

    // Glow and readable overlays.
    g.globalCompositeOperation = 'lighter';
    this.renderGlows(g, inView);
    g.globalCompositeOperation = 'source-over';
    if (this.app.settings.showCones) this.renderCones(g, inView);
    this.renderMeters(g, inView);
    if (this.mode === 'play') this.renderMarkers(g);

    // Screen-space: rain, vignette, flash, edge arrow.
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.renderRain(g, cw, ch);
    g.drawImage(app.vignette, 0, 0, cw, ch);
    // Grab the capture polaroid before the flash whites out the frame.
    if (this.pendingSnap) { this.takeSnapshot(this.pendingSnap); this.pendingSnap = null; }
    if (this.mode === 'play' && this.maxMeter > 0.05) {
      const m = Math.min(1, this.maxMeter);
      const r = Math.hypot(cw, ch) / 2;
      const grad = g.createRadialGradient(cw / 2, ch / 2, r * 0.45, cw / 2, ch / 2, r);
      grad.addColorStop(0, 'rgba(200,30,25,0)');
      grad.addColorStop(1, `rgba(200,30,25,${0.06 + m * 0.22})`);
      g.fillStyle = grad;
      g.fillRect(0, 0, cw, ch);
    }
    if (this.mode === 'play') this.renderEdgeArrow(g, cw, ch, z, vx, vy);
    if (this.flash > 0) {
      g.fillStyle = `rgba(255,255,255,${Math.min(0.85, this.flash * 0.85)})`;
      g.fillRect(0, 0, cw, ch);
    }
  }

  drawCanopy(g, inView) {
    for (const pr of this.map.props) {
      if (pr.type !== 'canopy' || !inView(pr.x, pr.y, 140)) continue;
      const under = this.mode === 'play' && Math.abs(this.player.x - pr.x) < 110 && Math.abs(this.player.y - pr.y) < 80;
      g.save();
      g.globalAlpha = under ? 0.38 : 0.96;
      const x = pr.x - 110, y = pr.y - 78, w = 216, h = 150;
      g.fillStyle = 'rgba(0,0,0,0.4)';
      g.fillRect(x + 8, y + 10, w, h);
      g.fillStyle = '#6b7078';
      g.fillRect(x, y, w, h);
      // Roof panels and seams.
      g.strokeStyle = 'rgba(0,0,0,0.25)';
      g.lineWidth = 1;
      for (let i = 1; i < 9; i++) { g.beginPath(); g.moveTo(x + i * (w / 9), y + 12); g.lineTo(x + i * (w / 9), y + h); g.stroke(); }
      g.fillStyle = 'rgba(255,255,255,0.07)';
      g.fillRect(x, y + 12, w, h / 2 - 6);
      // Red fascia with the brand.
      g.fillStyle = '#9e2226';
      g.fillRect(x, y, w, 12);
      g.fillRect(x, y + h - 5, w, 5);
      g.fillStyle = '#f4efe6';
      g.font = '800 10px "Public Sans", sans-serif';
      g.textAlign = 'center';
      g.fillText('LIBERTY FUEL  ·  OPEN 24 HRS', pr.x - 2, y + 9.5);
      // Rooftop vents.
      g.fillStyle = '#4b5057';
      for (const [vx2, vy2] of [[x + 40, y + 50], [x + w - 60, y + 90]]) { g.fillRect(vx2, vy2, 18, 12); }
      g.restore();
    }
  }

  drawGlint(g, x, y) {
    const a = 0.5 + Math.sin(this.t * 4 + x) * 0.3;
    g.save();
    g.translate(x, y);
    g.strokeStyle = `rgba(255,230,150,${a})`;
    g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(-6, 0); g.lineTo(6, 0); g.moveTo(0, -6); g.lineTo(0, 6); g.stroke();
    g.beginPath(); g.arc(0, 0, 9 + Math.sin(this.t * 3) * 1.5, 0, Math.PI * 2); g.stroke();
    g.restore();
  }

  renderLighting(g, vx, vy, vw, vh, z) {
    const app = this.app;
    const lc = app.lightCanvas, lg = app.lightCtx;
    const LQ = app.lightQ;
    lg.setTransform(1, 0, 0, 1, 0, 0);
    lg.globalCompositeOperation = 'source-over';
    lg.fillStyle = `rgb(${AMBIENT[0]},${AMBIENT[1]},${AMBIENT[2]})`;
    lg.fillRect(0, 0, lc.width, lc.height);
    lg.globalCompositeOperation = 'lighter';
    const ls = LIGHT_SCALE;
    lg.drawImage(this.lightBake.canvas, vx * ls, vy * ls, vw * ls, vh * ls, 0, 0, lc.width, lc.height);
    const scale = z * LQ;
    const off = { x: vx, y: vy };
    // Flickering and TV lights.
    for (const l of this.map.lights) {
      if (l.broken || !(l.flicker || l.kind === 'tv')) continue;
      if (l.x < vx - l.r || l.x > vx + vw + l.r || l.y < vy - l.r || l.y > vy + vh + l.r) continue;
      let k;
      if (l.kind === 'tv') k = 0.35 + 0.25 * Math.sin(this.t * 7 + l.x) * Math.sin(this.t * 3.1 + l.y);
      else k = hash2(Math.floor(this.t * 12), l.id, 3) < 0.25 ? 0.05 : 0.95;
      paintLight(lg, l, scale, l.intensity * k, off);
    }
    // Listening lamps pulse.
    for (const lp of this.lamps) if (lp.pulse > 0) paintLight(lg, { ...lp.l, color: [90, 150, 255], r: lp.l.r * 0.8 }, scale, lp.pulse * 0.6, off);
    // Doorbell porch lights.
    for (const d of this.doorbells) if (d.triggered > 0) paintLight(lg, { x: d.x + Math.cos(d.angle) * 12, y: d.y + Math.sin(d.angle) * 12, r: 110, color: [255, 236, 200], poly: null }, scale, Math.min(1, d.triggered), off);
    // Ambassador flashlights.
    for (const a of this.ambs) {
      const ang = a.angle + a.look;
      const poly = this.map.visPoly(a.x, a.y, AMB.range + 20, ang - AMB.half, ang + AMB.half, 22, F_LOW);
      poly.unshift(a.x, a.y);
      paintLight(lg, { x: a.x, y: a.y, r: AMB.range + 20, color: [255, 244, 214], poly }, scale, 0.95, off);
    }
    if (this.mode === 'play') {
      const p = this.player;
      // A little night-adjusted visibility so the player always reads, plus the phone screen.
      paintLight(lg, { x: p.x, y: p.y, r: 54, color: [120, 140, 190], poly: null }, scale, 0.32, off);
      if (p.hasPhone && p.mode !== 'run') paintLight(lg, { x: p.x + Math.cos(p.angle) * 10, y: p.y + Math.sin(p.angle) * 10, r: 34, color: [150, 210, 255], poly: null }, scale, 0.45, off);
      if (this.phone.onGround) paintLight(lg, { x: this.phone.x, y: this.phone.y, r: 30, color: [150, 210, 255], poly: null }, scale, 0.5 + this.phone.pulse, off);
      if (this.photoFlash > 0) paintLight(lg, { x: p.x, y: p.y, r: 260, color: [255, 255, 255], poly: null }, scale, this.photoFlash * 4, off);
    }
    // Multiply onto the frame.
    g.setTransform(app.dpr, 0, 0, app.dpr, 0, 0);
    g.globalCompositeOperation = 'multiply';
    g.drawImage(lc, 0, 0, app.w, app.h);
    g.globalCompositeOperation = 'source-over';
  }

  renderGlows(g, inView) {
    // Lamp heads and their wet reflections.
    for (const l of this.map.lights) {
      if (l.broken || !inView(l.x, l.y, 100)) continue;
      if (l.kind === 'street' || l.kind === 'parklamp') {
        const flick = l.flicker ? (hash2(Math.floor(this.t * 12), l.id, 3) < 0.25 ? 0.1 : 1) : 1;
        const grad = g.createRadialGradient(l.x, l.y, 0, l.x, l.y, 26);
        grad.addColorStop(0, `rgba(255,200,130,${0.85 * flick})`);
        grad.addColorStop(0.3, `rgba(255,150,70,${0.35 * flick})`);
        grad.addColorStop(1, 'rgba(255,120,40,0)');
        g.fillStyle = grad;
        g.beginPath(); g.arc(l.x, l.y, 26, 0, Math.PI * 2); g.fill();
        // Reflection streak on wet asphalt.
        if (l.kind === 'street') {
          const ry = l.y + 46;
          const rg = g.createLinearGradient(l.x, l.y + 10, l.x, ry + 40);
          rg.addColorStop(0, `rgba(255,150,70,${0.1 * flick})`);
          rg.addColorStop(1, 'rgba(255,150,70,0)');
          g.fillStyle = rg;
          g.fillRect(l.x - 5, l.y + 10, 10, 76);
        }
      } else if (l.kind === 'window' || l.kind === 'tv') {
        g.fillStyle = l.kind === 'tv' ? 'rgba(120,170,255,0.35)' : 'rgba(255,200,130,0.35)';
        g.fillRect(l.x - 6, l.y - 3, 12, 6);
      } else if (l.kind === 'neon') {
        const k = l.flicker ? (hash2(Math.floor(this.t * 8), l.id, 5) < 0.2 ? 0.15 : 1) : 1;
        const [r, gg, b] = l.color;
        const glow = g.createRadialGradient(l.x, l.y, 0, l.x, l.y, 46);
        glow.addColorStop(0, `rgba(${r},${gg},${b},${0.28 * k})`);
        glow.addColorStop(1, `rgba(${r},${gg},${b},0)`);
        g.fillStyle = glow;
        g.beginPath(); g.arc(l.x, l.y, 46, 0, Math.PI * 2); g.fill();
        // The tube itself, on the storefront edge.
        const fy = l.fy ?? l.y;
        g.strokeStyle = `rgba(${Math.min(255, r + 60)},${Math.min(255, gg + 60)},${Math.min(255, b + 60)},${0.85 * k})`;
        g.lineWidth = 2;
        g.beginPath(); g.moveTo(l.x - 24, fy); g.lineTo(l.x + 24, fy); g.stroke();
      }
    }
    // HERD tally lights.
    for (const h of this.herd) {
      if (!inView(h.x, h.y)) continue;
      const on = h.meter > 0.05 ? 1 : (Math.sin(this.t * 3 + h.seed) > 0.85 ? 0.9 : 0.25);
      const lx = h.x + Math.cos(h.angle) * 9, ly = h.y + Math.sin(h.angle) * 9;
      const grad = g.createRadialGradient(lx, ly, 0, lx, ly, 12);
      grad.addColorStop(0, `rgba(255,50,40,${0.8 * on})`);
      grad.addColorStop(1, 'rgba(255,30,20,0)');
      g.fillStyle = grad;
      g.beginPath(); g.arc(lx, ly, 12, 0, Math.PI * 2); g.fill();
    }
    for (const pg of this.pigeons) {
      const grad = g.createRadialGradient(pg.x, pg.y, 0, pg.x, pg.y, 10);
      grad.addColorStop(0, 'rgba(255,60,40,0.5)');
      grad.addColorStop(1, 'rgba(255,60,40,0)');
      g.fillStyle = grad;
      g.beginPath(); g.arc(pg.x, pg.y, 10, 0, Math.PI * 2); g.fill();
    }
    for (const d of this.doorbells) {
      if (!inView(d.x, d.y)) continue;
      g.fillStyle = d.triggered > 0 ? 'rgba(90,170,255,0.6)' : 'rgba(90,170,255,0.18)';
      g.beginPath(); g.arc(d.x, d.y, d.triggered > 0 ? 8 : 4, 0, Math.PI * 2); g.fill();
    }
    // Rings (pings, captures).
    for (const r of this.rings) {
      const k = r.t / r.life;
      const [cr, cg, cb] = r.color;
      g.strokeStyle = `rgba(${cr},${cg},${cb},${(1 - k) * 0.7})`;
      g.lineWidth = 3 * (1 - k) + 1;
      g.beginPath(); g.arc(r.x, r.y, 10 + k * 120, 0, Math.PI * 2); g.stroke();
    }
    if (this.objective && !this.objDone && this.mode === 'play') {
      const o = this.objective;
      const grad = g.createRadialGradient(o.x, o.y, 0, o.x, o.y, 40);
      grad.addColorStop(0, `rgba(255,210,100,${0.25 + Math.sin(this.t * 3) * 0.08})`);
      grad.addColorStop(1, 'rgba(255,210,100,0)');
      g.fillStyle = grad;
      g.beginPath(); g.arc(o.x, o.y, 40, 0, Math.PI * 2); g.fill();
    }
  }

  renderCones(g, inView) {
    for (const h of this.herd) {
      if (!inView(h.x, h.y, HERD_RANGE)) continue;
      const poly = this.map.visPoly(h.ox, h.oy, HERD_RANGE, h.angle - HERD_HALF, h.angle + HERD_HALF, 26, F_HIGH);
      const m = h.meter;
      const cool = h.cooldown > 0;
      g.beginPath();
      g.moveTo(h.ox, h.oy);
      for (let i = 0; i < poly.length; i += 2) g.lineTo(poly[i], poly[i + 1]);
      g.closePath();
      const grad = g.createRadialGradient(h.ox, h.oy, 0, h.ox, h.oy, HERD_RANGE);
      const a = cool ? 0.04 : 0.1 + m * 0.18;
      grad.addColorStop(0, `rgba(255,60,50,${a * 1.6})`);
      grad.addColorStop(1, `rgba(255,60,50,${a * 0.3})`);
      g.fillStyle = grad;
      g.fill();
      g.strokeStyle = `rgba(255,90,80,${cool ? 0.12 : 0.3 + m * 0.5})`;
      g.lineWidth = 1.2;
      g.stroke();
      // A scan line sweeping the cone.
      if (!cool) {
        const s = ((this.t * 0.6 + h.seed) % 1);
        g.strokeStyle = `rgba(255,120,100,${0.18})`;
        g.beginPath(); g.arc(h.ox, h.oy, s * HERD_RANGE, h.angle - HERD_HALF, h.angle + HERD_HALF); g.stroke();
      }
    }
    for (const d of this.doorbells) {
      if (!inView(d.x, d.y, 160)) continue;
      const poly = this.map.visPoly(d.ox, d.oy, 150, d.angle - 1.05, d.angle + 1.05, 16, F_LOW);
      g.beginPath(); g.moveTo(d.ox, d.oy);
      for (let i = 0; i < poly.length; i += 2) g.lineTo(poly[i], poly[i + 1]);
      g.closePath();
      g.fillStyle = `rgba(90,170,255,${0.05 + d.meter * 0.18})`;
      g.fill();
      g.strokeStyle = `rgba(110,180,255,${0.16 + d.meter * 0.4})`;
      g.setLineDash([4, 5]);
      g.stroke();
      g.setLineDash([]);
    }
    for (const pg of this.pigeons) {
      if (this.mode !== 'play') continue;
      g.strokeStyle = `rgba(255,90,80,${0.25 + pg.meter * 0.5})`;
      g.fillStyle = `rgba(255,70,60,${0.05 + pg.meter * 0.15})`;
      g.setLineDash([3, 5]);
      g.beginPath(); g.arc(pg.fx, pg.fy, 70, 0, Math.PI * 2); g.fill(); g.stroke();
      g.setLineDash([]);
    }
    for (const a of this.ambs) {
      if (!inView(a.x, a.y, AMB.range)) continue;
      const ang = a.angle + a.look;
      const poly = this.map.visPoly(a.x, a.y, AMB.range, ang - AMB.half, ang + AMB.half, 18, F_LOW);
      g.beginPath(); g.moveTo(a.x, a.y);
      for (let i = 0; i < poly.length; i += 2) g.lineTo(poly[i], poly[i + 1]);
      g.closePath();
      const hot = a.state === 'chase' ? 0.3 : a.meter * 0.25;
      g.fillStyle = `rgba(255,214,120,${0.05 + hot})`;
      g.fill();
      g.strokeStyle = `rgba(255,220,140,${0.2 + hot})`;
      g.stroke();
    }
  }

  renderMeters(g, inView) {
    const drawArc = (x, y, m, color) => {
      g.save();
      g.lineWidth = 3;
      g.strokeStyle = 'rgba(0,0,0,0.5)';
      g.beginPath(); g.arc(x, y, 11, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = color;
      g.beginPath(); g.arc(x, y, 11, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, m)); g.stroke();
      g.restore();
    };
    for (const h of this.herd) if (h.meter > 0.02 && inView(h.x, h.y)) drawArc(h.x, h.y - 22, h.meter, '#ff5a4a');
    for (const d of this.doorbells) if (d.meter > 0.02 && inView(d.x, d.y)) drawArc(d.x, d.y - 20, d.meter, '#5aa9ff');
    for (const pg of this.pigeons) if (pg.meter > 0.02) drawArc(pg.x, pg.y - 26, pg.meter, '#ff5a4a');
    for (const a of this.ambs) {
      if (!inView(a.x, a.y)) continue;
      if (a.meter > 0.02 && a.state !== 'chase') drawArc(a.x, a.y - 26, a.meter, '#ffd24a');
      if (a.iconT > 0 || a.state === 'chase' || a.state === 'search' || a.state === 'investigate') {
        const icon = a.state === 'chase' ? '!' : '?';
        g.save();
        g.font = '800 18px "Public Sans", sans-serif';
        g.textAlign = 'center';
        g.fillStyle = 'rgba(0,0,0,0.6)';
        g.fillText(icon, a.x + 1, a.y - 33);
        g.fillStyle = icon === '!' ? '#ff4a3a' : '#ffd24a';
        g.fillText(icon, a.x, a.y - 34);
        g.restore();
      }
    }
    // The player's own "being watched" eye.
    if (this.mode === 'play' && this.maxMeter > 0.02) {
      const p = this.player;
      const m = Math.min(1, this.maxMeter);
      g.save();
      g.translate(p.x, p.y - 30);
      g.fillStyle = 'rgba(0,0,0,0.55)';
      g.beginPath(); g.ellipse(0, 0, 13, 8, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = m > 0.7 ? '#ff4a3a' : '#ffd24a';
      g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(-11, 0); g.quadraticCurveTo(0, -9, 11, 0); g.quadraticCurveTo(0, 9, -11, 0); g.stroke();
      g.fillStyle = g.strokeStyle;
      g.beginPath(); g.arc(0, 0, 2 + m * 3, 0, Math.PI * 2); g.fill();
      g.restore();
    }
  }

  renderMarkers(g) {
    if (this.objective && !this.objDone) drawMarker(g, this.objective.x, this.objective.y, this.t);
    if (this.objDone) {
      const h = this.map.landmarks.home;
      drawMarker(g, h.x, h.y, this.t, '#8fd18f');
    }
  }

  renderEdgeArrow(g, cw, ch, z, vx, vy) {
    const tgt = this.objDone ? this.map.landmarks.home : this.objective;
    if (!tgt) return;
    const sx = (tgt.x - vx) * z, sy = (tgt.y - vy) * z;
    const m = 46;
    if (sx > m && sx < cw - m && sy > m && sy < ch - m) return;
    const cx = cw / 2, cy = ch / 2;
    const ang = Math.atan2(sy - cy, sx - cx);
    // Ride an inset frame that keeps clear of the HUD corners.
    const t = Math.min(Math.abs((cw / 2 - 80) / (Math.cos(ang) || 1e-6)), Math.abs((ch / 2 - 130) / (Math.sin(ang) || 1e-6)));
    const ex = clamp(cx + Math.cos(ang) * t, 80, cw - 80), ey = clamp(cy + Math.sin(ang) * t, 130, ch - 130);
    g.save();
    g.translate(ex, ey);
    g.rotate(ang);
    g.fillStyle = this.objDone ? 'rgba(143,209,143,0.9)' : 'rgba(255,216,102,0.92)';
    g.beginPath(); g.moveTo(14, 0); g.lineTo(-8, -10); g.lineTo(-3, 0); g.lineTo(-8, 10); g.closePath(); g.fill();
    g.restore();
    const dist = Math.round(Math.hypot(tgt.x - this.player.x, tgt.y - this.player.y) / T * 1.5);
    g.save();
    g.font = '600 12px "IBM Plex Mono", monospace';
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.textAlign = 'center';
    g.fillText(`${dist} m`, ex - Math.cos(ang) * 26, ey - Math.sin(ang) * 26 + 4);
    g.restore();
  }

  renderRain(g, cw, ch) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.lineWidth = 1;
    const slant = 0.18;
    const dt = this.frameDt || 1 / 60;
    // Three brightness bands, one path each.
    const bands = [[], [], []];
    for (const r of this.rain) {
      r.y += r.v * dt * 1.6;
      r.x += r.v * dt * 1.6 * slant * (ch / cw);
      if (r.y > 1.05) { r.y = -0.05; r.x = Math.random() * 1.1 - 0.1; }
      if (r.x > 1.05) r.x -= 1.1;
      bands[r.a < 0.17 ? 0 : r.a < 0.25 ? 1 : 2].push(r);
    }
    const alphas = [0.13, 0.21, 0.29];
    bands.forEach((band, i) => {
      g.strokeStyle = `rgba(170,190,220,${alphas[i]})`;
      g.beginPath();
      for (const r of band) {
        const x = r.x * cw, y = r.y * ch;
        g.moveTo(x, y); g.lineTo(x - r.l * slant, y - r.l);
      }
      g.stroke();
    });
    g.restore();
  }

  takeSnapshot(kind) {
    if (!this.hudEls) return;
    const app = this.app;
    const p = this.player;
    const z = this.view.z;
    const sx = (p.x - this.view.x) * z * app.dpr, sy = (p.y - this.view.y) * z * app.dpr;
    const w = 220, h = 150;
    const c = el('canvas', { width: w, height: h, class: 'snap-img' });
    const g = c.getContext('2d');
    const rw = 260 * app.dpr * (z / 1.4), rh = rw * (h / w);
    try {
      g.filter = 'grayscale(1) contrast(1.35) brightness(1.7)';
      g.drawImage(app.canvas, sx - rw / 2, sy - rh / 2, rw, rh, 0, 0, w, h);
      g.filter = 'none';
    } catch { /* canvas read can fail; the card still shows */ }
    g.strokeStyle = '#ff4a3a';
    g.lineWidth = 2;
    g.strokeRect(w / 2 - 22, h / 2 - 22, 44, 44);
    g.fillStyle = 'rgba(0,0,0,0.6)';
    g.fillRect(0, h - 18, w, 18);
    g.fillStyle = '#fff';
    g.font = '600 10px "IBM Plex Mono", monospace';
    g.fillText(`${fmtClock(this.clock / NIGHT_SECONDS * 360)}  ${kind.toUpperCase()}  #${String(++this.snapCount).padStart(3, '0')}`, 6, h - 6);
    const conf = 86 + Math.floor(Math.random() * 13);
    const card = el('div', { class: 'snap' }, c, el('div', { class: 'snap-cap' }, el('b', {}, `MATCH ${conf}%`), ` ${PLAYER.short.toUpperCase()} · ID ${PLAYER.id}`));
    this.hudEls.snaps.prepend(card);
    requestAnimationFrame(() => card.classList.add('in'));
    while (this.hudEls.snaps.children.length > 3) this.hudEls.snaps.lastChild.remove();
    setTimeout(() => { card.classList.add('out'); setTimeout(() => card.remove(), 600); }, 5200);
  }
}

export function nearestStreet(x, y) {
  let best = 'Ward 9', bd = Infinity;
  for (const r of H_ROADS) { const d = Math.abs(y / T - (r.a + r.b + 1) / 2); if (d < bd) { bd = d; best = r.name; } }
  for (const r of V_ROADS) { const d = Math.abs(x / T - (r.a + r.b + 1) / 2); if (d < bd) { bd = d; best = r.name; } }
  return best;
}
