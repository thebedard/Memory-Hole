import '@fontsource/public-sans/latin-400.css';
import '@fontsource/public-sans/latin-600.css';
import '@fontsource/public-sans/latin-700.css';
import '@fontsource/public-sans/latin-800.css';
import '@fontsource/merriweather/latin-400.css';
import '@fontsource/merriweather/latin-700.css';
import '@fontsource/merriweather/latin-900.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-600.css';
import '@fontsource/caveat/latin-600.css';
import '@fontsource/caveat/latin-700.css';
import './styles/base.css';
import './styles/portal.css';
import './styles/night.css';

import { og } from '@opengamehq/sdk';
import { getMap } from './world/map.js';
import { WorldArt, bakeLights } from './world/art.js';
import { NightScene } from './night/night.js';
import { greedyBest } from './world/gis.js';
import { PortalScene, InterviewScene } from './portal/portal.js';
import { DAYS, ENDINGS, PLAYER } from './content/days.js';
import { audio } from './core/audio.js';
import { input } from './core/input.js';
import { newRun, save, load, clearSave, loadSettings, saveSettings, TRUST_TAKEN, trustLabel } from './core/state.js';
import { el, sleep } from './core/util.js';
import { sealSVG } from './portal/seal.js';

class App {
  constructor() {
    this.canvas = document.getElementById('world');
    this.ctx = this.canvas.getContext('2d', { alpha: false });
    this.layer = document.getElementById('layer');
    this.settings = loadSettings();
    this.applySettings();
    this.lightQ = 0.5;
    this.lightCanvas = document.createElement('canvas');
    this.lightCtx = this.lightCanvas.getContext('2d');
    this.scene = null;
    this.run = null;
    this.input = input;
    this.debug = { greedyBest, DAYS }; // used by automated playtests
    this.last = performance.now();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    const unlock = () => { audio.unlock(); audio.setVolumes(this.settings); };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    requestAnimationFrame((t) => this.frame(t));
  }

  resize() {
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    let dpr = Math.min(2, window.devicePixelRatio || 1);
    while (this.w * this.h * dpr * dpr > 4.5e6 && dpr > 1) dpr -= 0.25;
    this.dpr = dpr;
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.canvas.style.width = `${this.w}px`;
    this.canvas.style.height = `${this.h}px`;
    this.lightCanvas.width = Math.ceil(this.w * this.lightQ);
    this.lightCanvas.height = Math.ceil(this.h * this.lightQ);
    const v = document.createElement('canvas');
    v.width = Math.ceil(this.w / 2);
    v.height = Math.ceil(this.h / 2);
    const g = v.getContext('2d');
    const r = Math.hypot(v.width, v.height) / 2;
    const grad = g.createRadialGradient(v.width / 2, v.height / 2, r * 0.35, v.width / 2, v.height / 2, r);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.62)');
    g.fillStyle = grad;
    g.fillRect(0, 0, v.width, v.height);
    this.vignette = v;
  }

  frame(t) {
    const dt = Math.min(0.05, (t - this.last) / 1000);
    this.last = t;
    try {
      if (this.scene && this.scene.update && !this.hostPaused) this.scene.update(dt);
      if (this.scene && this.scene.render && this.mode !== 'day') this.scene.render();
    } catch (err) {
      console.error(err);
    }
    input.endFrame();
    requestAnimationFrame((tt) => this.frame(tt));
  }

  setMode(m) {
    this.mode = m;
    document.body.dataset.mode = m;
  }

  applySettings() {
    audio.setVolumes(this.settings);
    document.body.classList.toggle('reduced-motion', !!this.settings.reducedMotion);
    document.documentElement.style.setProperty('--text-scale', String(this.settings.textScale || 1));
  }

  // ---------- OpenGame host ----------
  // Nothing here is required: outside OpenGame init resolves at once and nothing else fires.
  connectHost() {
    this.hostStarted = og.init().catch(() => null);
    og.onPause((paused) => {
      this.hostPaused = !!paused;
      input.clear();
      if (audio.ctx) {
        if (paused) audio.ctx.suspend();
        else audio.ctx.resume();
      }
    });
    og.audio.onHostMute((muted) => audio.setMuted(!!muted));
  }

  // ---------- Boot ----------
  async boot() {
    this.connectHost();
    const bar = document.getElementById('load-fill');
    const label = document.getElementById('load-label');
    this.bootTimes = [];
    const t0 = performance.now();
    const step = async (pct, text) => {
      this.bootTimes.push([text, Math.round(performance.now() - t0)]);
      bar.style.width = `${pct}%`;
      label.textContent = text;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    };
    await step(5, 'Loading typefaces');
    try {
      await Promise.race([
        Promise.all(['400 12px "Public Sans"', '700 12px "Public Sans"', '800 12px "Public Sans"', '700 12px "Merriweather"', '900 12px "Merriweather"', '400 12px "IBM Plex Mono"', '600 12px "IBM Plex Mono"', '700 12px "Caveat"'].map((f) => document.fonts.load(f))),
        sleep(2500),
      ]);
    } catch { /* fall back to system fonts */ }
    await step(20, 'Surveying Ward 9');
    this.map = getMap();
    await step(40, 'Painting the streets');
    this.art = new WorldArt(this.map);
    this.art.bake();
    await step(70, 'Switching on the streetlights');
    this.lightBake = bakeLights(this.map);
    await step(96, 'Calibrating cameras');
    await sleep(120);
    await step(100, 'Ready');
    document.getElementById('loading').classList.add('done');
    setTimeout(() => document.getElementById('loading').remove(), 700);
    this.toTitle();
    // The title is the first frame the player can act in.
    Promise.resolve(this.hostStarted).then(() => { try { og.ready(); } catch { /* outside OpenGame */ } });
  }

  // ---------- Scenes ----------
  switchScene(scene) {
    if (this.scene && this.scene.stop) this.scene.stop();
    this.scene = scene;
    if (scene && scene.start) scene.start();
  }

  clearLayer() { this.layer.innerHTML = ''; }

  toTitle() {
    audio.stopAllLoops(0.5);
    this.clearLayer();
    this.setMode('title');
    const night = { ...DAYS[1].night, preNodes: DAYS[2].night.preNodes, ambassadors: ['libertyLoop', 'freedomLine', 'eastLoop'], pigeons: ['parkCircle', 'libertySweep'] };
    this.switchScene(new NightScene(this, { mode: 'attract', night, dayN: 2 }));
    const saved = load();
    const menu = el('div', { class: 'title-menu' });
    const btn = (label, fn, primary) => el('button', { class: `tbtn ${primary ? 'primary' : ''}`, onclick: () => { audio.unlock(); audio.click(); fn(); } }, label);
    menu.append(btn('Begin your shift', () => this.signIn(true), true));
    if (saved && saved.phase !== 'ending') menu.append(btn(`Continue · Day ${saved.day} ${saved.phase === 'night' ? '(night)' : ''}`, () => this.continueGame(saved)));
    menu.append(btn('How to play', () => this.howTo()), btn('Settings', () => this.openSettings()), btn('Credits', () => this.credits()));
    const title = el('div', { class: 'title' },
      el('div', { class: 'title-inner' },
        el('div', { class: 'title-kicker' }, 'Ward 9 · Present day'),
        el('h1', { class: 'title-logo' }, el('span', {}, 'MEMORY'), el('span', {}, 'HOLE')),
        el('p', { class: 'title-tag' }, 'By day you write the official lies. By night you sneak past them.'),
        menu,
        window.matchMedia && window.matchMedia('(pointer: coarse)').matches && !window.matchMedia('(any-pointer: fine)').matches
          ? el('p', { class: 'title-warn' }, 'Memory Hole is played with a keyboard and mouse. On a phone or tablet you can read the day, but the nights need a keyboard.')
          : null),
      el('div', { class: 'title-foot' }, 'All surveillance in this game is fictional. Any resemblance to your neighborhood is a coincidence.'));
    this.layer.append(title);
    requestAnimationFrame(() => title.classList.add('in'));
    setTimeout(() => { const b = menu.querySelector('button'); if (b) b.focus(); }, 300);
    const startAudio = () => {
      if (this.mode !== 'title') return;
      audio.rain(0.8);
      audio.cityHum();
      audio.playMusic('night');
    };
    if (audio.ctx) startAudio();
    else {
      const once = () => { window.removeEventListener('pointerdown', once); window.removeEventListener('keydown', once); setTimeout(startAudio, 50); };
      window.addEventListener('pointerdown', once);
      window.addEventListener('keydown', once);
    }
  }

  signIn(fresh) {
    if (fresh) { this.run = newRun(); clearSave(); }
    this.clearLayer();
    const pw = el('input', { class: 'input', type: 'password', value: '', readonly: true, 'aria-label': 'Password' });
    const go = el('button', { class: 'btn btn-primary btn-block' }, 'Sign in');
    const card = el('div', { class: 'login' },
      el('div', { class: 'login-card' },
        el('div', { class: 'login-brand', html: sealSVG(64, 'login') }, el('div', {}, el('div', { class: 'pace-dept' }, 'Department of Public Affairs'), el('div', { class: 'pace-app' }, 'PACE Employee Sign-In'))),
        el('label', { class: 'lbl' }, 'Username', el('input', { class: 'input', type: 'text', value: 'swhitlow', readonly: true })),
        el('label', { class: 'lbl' }, 'Password', pw),
        el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: true, disabled: true }), el('span', {}, 'I consent to monitoring (required)')),
        go,
        el('p', { class: 'login-small' }, 'Forgot your password? It has been reset for your convenience.')),
      el('div', { class: 'login-foot' }, 'An official website of the government. Unauthorized use is a crime. Authorized use is a record.'));
    this.layer.append(card);
    this.setMode('day');
    if (this.scene && this.scene.stop) this.scene.stop();
    this.scene = null;
    audio.stopAllLoops(0.6);
    // Password autofills itself.
    let i = 0;
    const fill = setInterval(() => { pw.value += '•'; audio.key(); if (++i >= 10) clearInterval(fill); }, 70);
    go.addEventListener('click', () => { clearInterval(fill); audio.submit(); this.startDay(); });
    setTimeout(() => go.focus(), 900);
  }

  continueGame(saved) {
    this.run = saved;
    if (saved.phase === 'night') this.startNight();
    else if (saved.phase === 'interview') this.startInterview();
    else this.signIn(false);
  }

  persist() { if (this.run) save(this.run); }

  async card(kicker, big, sub, ms = 2200) {
    const c = el('div', { class: 'transition-card' }, el('div', { class: 'tc-kicker' }, kicker), el('div', { class: 'tc-big' }, big), sub ? el('div', { class: 'tc-sub' }, sub) : null);
    document.body.append(c);
    requestAnimationFrame(() => c.classList.add('in'));
    await sleep(ms);
    c.classList.add('out');
    setTimeout(() => c.remove(), 900);
    await sleep(250);
  }

  checkEndings() {
    const r = this.run;
    if (r.trust < TRUST_TAKEN) { this.ending('taken'); return true; }
    if (r.humanity <= 0) { this.ending('goodCitizen'); return true; }
    return false;
  }

  async startDay() {
    const r = this.run;
    r.phase = 'day';
    if (this.checkEndings()) return;
    this.persist();
    const d = DAYS[r.day - 1];
    audio.stopAllLoops(0.5);
    this.clearLayer();
    if (this.scene && this.scene.stop) this.scene.stop();
    this.scene = null;
    this.setMode('day');
    await this.card(`Day ${r.day} of 3`, `${d.weekday}, 8:57 AM`, 'Ward 9 Field Office · Office of Public Clarity');
    this.clearLayer();
    this.switchScene(new PortalScene(this, r));
  }

  async endDay() {
    const r = this.run;
    r.phase = 'night';
    this.persist();
    audio.stopAllLoops(0.8);
    if (this.scene && this.scene.stop) this.scene.stop();
    this.scene = null;
    this.clearLayer();
    this.setMode('day');
    await this.card('5:00 PM → 11:00 PM', 'You go home.', 'You eat standing up. The TV watches you eat. At 11:00 PM you put on your hoodie.', 3200);
    this.startNight();
  }

  startNight() {
    const r = this.run;
    r.phase = 'night';
    this.persist();
    this.clearLayer();
    this.setMode('night');
    const d = DAYS[r.day - 1];
    this.switchScene(new NightScene(this, { mode: 'play', run: r, night: d.night, dayN: r.day }));
  }

  async onNightEnd() {
    const r = this.run;
    audio.stopAllLoops(0.8);
    if (this.scene && this.scene.stop) this.scene.stop();
    this.scene = null;
    this.clearLayer();
    r.day += 1;
    if (r.trust < TRUST_TAKEN) { this.ending('taken'); return; }
    if (r.humanity <= 0) { this.ending('goodCitizen'); return; }
    if (r.day > 3) {
      r.phase = 'interview';
      this.persist();
      this.setMode('day');
      await this.card('Day 4', 'Thursday, 8:59 AM', 'Your badge does not open the door. Someone opens it for you.', 2800);
      this.startInterview();
      return;
    }
    this.startDay();
  }

  startInterview() {
    this.clearLayer();
    this.switchScene(new InterviewScene(this, this.run));
  }

  ending(kind) {
    const r = this.run;
    r.phase = 'ending';
    r.ending = kind;
    this.persist();
    clearSave();
    audio.stopAllLoops(1);
    if (this.scene && this.scene.stop) this.scene.stop();
    this.scene = null;
    this.clearLayer();
    this.setMode('day');
    const e = ENDINGS[kind];
    const baseLines = [...e.lines];
    const extra = [];
    if (kind === 'betrayed' || kind === 'refused') {
      const iv = r.choices.interview || {};
      if (iv.name && !/\bjo\b|pell/i.test(iv.name) && !iv.none) extra.push(`The name you wrote, “${iv.name.slice(0, 40)}”, did not match any employee. It was added to a list anyway.`);
      if (r.choices.gaveDrive === false && kind === 'refused') baseLines[2] = 'At six that morning, the porches of Ward 9 were empty. Jo printed what Jo could remember. It was not enough, but it was something.';
    }
    const lines = el('div', { class: 'end-lines' });
    const stats = el('div', { class: 'end-stats' },
      ...[
        ['Records corrected', r.stats.corrections],
        ['True things published', r.stats.truths],
        ['Times you were captured', r.stats.captures],
        ['Location pings logged', r.stats.pings],
        ['Evidence kept', r.evidence.length],
        ['Final Civic Trust Score', `${r.trust} (${trustLabel(r.trust)})`],
      ].map(([k, v]) => el('div', {}, el('span', {}, k), el('b', {}, String(v)))));
    const again = el('button', { class: 'tbtn primary' }, 'Play again');
    again.addEventListener('click', () => { audio.click(); this.toTitle(); });
    const wrap = el('div', { class: `ending ending-${kind}` },
      el('div', { class: 'end-inner' },
        el('div', { class: 'end-seal', html: sealSVG(70, 'end') }),
        el('div', { class: 'end-kicker' }, 'Department of Public Affairs · Final record'),
        el('h1', {}, e.title),
        lines,
        el('div', { class: 'end-stamp' }, e.stamp),
        stats,
        el('div', { class: 'end-actions' }, again),
        el('p', { class: 'end-credit' }, 'Memory Hole · made for OpenGame Game Jam #1 · with Claude')));
    this.layer.append(wrap);
    requestAnimationFrame(() => wrap.classList.add('in'));
    const all = [...baseLines, ...extra];
    all.forEach((t, i) => setTimeout(() => { lines.append(el('p', { class: 'end-line' }, t)); audio.key(); }, 900 + i * 1700));
    setTimeout(() => { wrap.querySelector('.end-stamp').classList.add('in'); audio.stamp(); }, 900 + all.length * 1700);
    setTimeout(() => again.focus(), 1200 + all.length * 1700);
    audio.playMusic('interview');
  }

  // ---------- Menus ----------
  modal(content, { onClose } = {}) {
    const close = el('button', { class: 'tbtn primary' }, 'Close');
    const box = el('div', { class: 'menu-modal', role: 'dialog', 'aria-modal': 'true' }, content, el('div', { class: 'mm-actions' }, close));
    const wrap = el('div', { class: 'menu-modal-wrap' }, box);
    const done = () => { window.removeEventListener('keydown', onKey, true); wrap.remove(); if (onClose) onClose(); };
    const onKey = (e) => { if (e.code === 'Escape') { e.preventDefault(); e.stopPropagation(); done(); } };
    close.addEventListener('click', () => { audio.click(); done(); });
    window.addEventListener('keydown', onKey, true);
    document.body.append(wrap);
    setTimeout(() => close.focus(), 30);
    return wrap;
  }

  openSettings() {
    const s = this.settings;
    const slider = (key, label) => {
      const val = el('span', { class: 'sl-val' }, `${Math.round(s[key] * 100)}%`);
      const input = el('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(s[key]), 'aria-label': label });
      input.addEventListener('input', () => { s[key] = Number(input.value); val.textContent = `${Math.round(s[key] * 100)}%`; this.applySettings(); saveSettings(s); });
      return el('label', { class: 'set-row' }, el('span', {}, label), input, val);
    };
    const toggle = (key, label, hint) => {
      const input = el('input', { type: 'checkbox', checked: !!s[key] });
      input.addEventListener('change', () => { s[key] = input.checked; this.applySettings(); saveSettings(s); audio.click(); });
      return el('label', { class: 'set-row set-toggle' }, input, el('span', {}, el('b', {}, label), hint ? el('small', {}, hint) : null));
    };
    this.modal(el('div', { class: 'settings' }, el('h2', {}, 'Settings'),
      slider('master', 'Master volume'), slider('music', 'Music'), slider('sfx', 'Sound effects'),
      toggle('showCones', 'Show detection cones', 'Draws what every camera, doorbell and Ambassador can see.'),
      toggle('reducedMotion', 'Reduced motion', 'No screen shake; softer capture flashes and transitions.')));
  }

  howTo() {
    this.modal(el('div', { class: 'howto' }, el('h2', {}, 'How to play'),
      el('div', { class: 'howto-grid' },
        el('div', {}, el('h3', {}, 'By day: PACE'), el('p', {}, 'You work for the Department of Public Affairs. Each day you get three tickets on the Department’s intranet:'),
          el('ul', {}, el('li', {}, el('b', {}, 'Records Correction:'), ' click every outdated fact in the archive to change it. Or don’t.'), el('li', {}, el('b', {}, 'Myth vs. Fact:'), ' compose the official debunk. Approved phrasing raises your score; slipping in the truth is risky.'), el('li', {}, el('b', {}, 'Community Safety:'), ' site HERD camera nodes on the map. They switch on tonight, on the streets you will walk.'))),
        el('div', {}, el('h3', {}, 'By night: Ward 9'), el('p', {}, 'Meet Jo and get home before 5:00 AM. Stay out of the red cones.'),
          el('ul', {},
            el('li', {}, el('b', {}, 'WASD'), ' move · ', el('b', {}, 'Shift'), ' sneak · ', el('b', {}, 'Space'), ' run'),
            el('li', {}, 'Sneak inside a hedge to hide. Shadows make you harder to see.'),
            el('li', {}, 'Doorbells react to movement: sneak past them.'),
            el('li', {}, 'Your phone pings your location every 30 s. Press ', el('b', {}, 'Q'), ' to leave it somewhere as a decoy. Don’t forget it.'),
            el('li', {}, el('b', {}, 'E'), ' interact · ', el('b', {}, 'M'), ' map · ', el('b', {}, 'Esc'), ' pause')))),
      el('p', { class: 'muted' }, 'Your Civic Trust Score goes down when you are seen. Below 300, the Department comes for you. Something else goes down when you comply.')));
  }

  credits() {
    this.modal(el('div', { class: 'howto' }, el('h2', {}, 'Credits'),
      el('p', {}, 'Memory Hole was made for OpenGame Game Jam #1, with Claude.'),
      el('p', {}, 'Inspired by the ideas of George Orwell’s Nineteen Eighty-Four (telescreens, the memory hole, doublethink). No characters, names or text from the novel are used.'),
      el('p', {}, 'Typefaces: Public Sans, Merriweather and IBM Plex Mono, under the SIL Open Font License. All art and sound are generated in code.'),
      el('p', {}, 'HERD, KNOCK, CivicConnect, the Department and Ward 9 are fictional. The Party has no left or right. It wants what every Party wants.'),
      el('p', { class: 'muted' }, 'This game makes no network calls and keeps no analytics. Progress is saved in your browser only.')));
  }
}

const app = new App();
window.__app = app; // handle for automated playtests
app.boot();
