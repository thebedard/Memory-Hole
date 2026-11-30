// PACE: the Department of Public Affairs' Content Engine. The day half of the game.

import { DAYS, PLAYER, SLOGANS, RETIRED_WORDS } from '../content/days.js';
import { el, clamp } from '../core/util.js';
import { audio } from '../core/audio.js';
import { applyDelta, trustLabel } from '../core/state.js';
import { sealSVG, flagSVG, ICONS } from './seal.js';
import { drawGIS, drawConeGIS, drawPin, coverage, greedyBest } from '../world/gis.js';
import { T, W, H } from '../world/map.js';

const ASSIST = [
  { q: 'Why does my Civic Trust Score change?', a: 'Your Civic Trust Score reflects your helpfulness, punctuality, word choice, sleep, location history and other factors. It is calculated with care. It is never wrong.' },
  { q: 'Can I see my own records?', a: 'Records about you are maintained for your benefit. Viewing them would not benefit you.' },
  { q: 'Who decides what is misinformation?', a: 'Misinformation is anything that is not information. Information is what the Department publishes. I hope that helps!' },
  { q: 'Is this chat private?', a: 'Yes! This chat is private between you, me and our Community Safety Partners.' },
];

function shell(app, run, { title, nav = true } = {}) {
  const banner = el('section', { class: 'gov-banner' },
    el('div', { class: 'gov-banner-in' },
      el('span', { class: 'gov-flag', html: flagSVG() }),
      el('span', {}, 'An official website of the government. '),
      el('button', { class: 'gov-how', 'aria-expanded': 'false', onclick: (e) => {
        const open = banner.classList.toggle('open');
        e.currentTarget.setAttribute('aria-expanded', open ? 'true' : 'false');
        audio.click();
      } }, 'Here’s how we know')),
    el('div', { class: 'gov-banner-more' },
      el('div', {}, el('b', {}, 'Official websites use .gov'), el('p', {}, 'A .gov website belongs to the government. We know because we made it.')),
      el('div', {}, el('b', {}, 'Secure websites use HTTPS'), el('p', {}, 'A lock means you are connected securely to us, and only us, and everyone we share with.'))));
  const trust = el('div', { class: 'pace-trust' });
  const header = el('header', { class: 'pace-header' },
    el('div', { class: 'pace-brand', html: `${sealSVG(54, 'hdr')}` },
      el('div', {}, el('div', { class: 'pace-dept' }, 'Department of Public Affairs'), el('div', { class: 'pace-app' }, 'PACE · Public Affairs Content Engine ', el('span', {}, 'v4.2')))),
    el('div', { class: 'pace-user' },
      el('div', { class: 'pace-user-name' }, `${PLAYER.name}, ${PLAYER.grade}`),
      trust));
  const navEl = el('nav', { class: 'pace-nav', 'aria-label': 'Primary' });
  const slogan = el('div', { class: 'pace-slogan' }, SLOGANS[(run.day * 3) % SLOGANS.length]);
  const main = el('main', { class: 'pace-main', id: 'pace-main' });
  const footer = el('footer', { class: 'pace-footer' },
    el('div', { class: 'pace-footer-in' },
      el('div', { class: 'pace-footer-brand', html: sealSVG(40, 'ftr') }, el('div', {}, el('b', {}, 'Department of Public Affairs'), el('div', {}, 'Ward 9 Field Office · Office of Public Clarity'))),
      el('ul', { class: 'pace-footer-links' },
        ...['Accessibility', 'FOIA (coming soon)', 'Privacy Policy (there is no privacy policy)', 'No FEAR Act', 'Inspector General (vacant)', 'Report a Neighbor'].map((t) => el('li', {}, el('span', {}, t)))),
      el('div', { class: 'pace-footer-small' }, 'This system is monitored. By using this system you consent to monitoring. You have always consented to monitoring.')));
  const root = el('div', { class: 'pace', role: 'application' }, banner, header, navEl, slogan, main, footer);
  const setTrust = () => {
    trust.innerHTML = `Civic Trust Score <b>${run.trust}</b> <span class="badge badge-${trustLabel(run.trust).replace(/\s/g, '').toLowerCase()}">${trustLabel(run.trust)}</span>`;
  };
  setTrust();
  return { root, main, navEl, setTrust, slogan };
}

function toast(container, html, kind = 'info') {
  const t = el('div', { class: `pace-toast toast-${kind}`, role: 'status' }, el('span', { class: 'toast-ic', html: ICONS[kind === 'bad' ? 'x' : kind === 'good' ? 'check' : kind === 'warn' ? 'warn' : 'info'] }), el('div', { html }));
  container.append(t);
  requestAnimationFrame(() => t.classList.add('in'));
  setTimeout(() => { t.classList.remove('in'); setTimeout(() => t.remove(), 400); }, 5200);
}

export class PortalScene {
  constructor(app, run) {
    this.app = app;
    this.run = run;
    this.day = DAYS[run.day - 1];
    this.status = Object.fromEntries(this.day.tickets.map((t) => [t.id, 'Open']));
    this.read = new Set();
  }

  start() {
    const s = shell(this.app, this.run, {});
    this.s = s;
    this.toasts = el('div', { class: 'pace-toasts' });
    s.root.append(this.toasts);
    s.root.append(this.buildAssistant());
    this.app.layer.append(s.root);
    this.app.setMode('day');
    this.renderNav('dash');
    this.dashboard();
    audio.officeAmbience();
    audio.playMusic('hold');
    this.sloganTimer = setInterval(() => {
      s.slogan.classList.add('swap');
      setTimeout(() => { s.slogan.textContent = SLOGANS[Math.floor(Math.random() * SLOGANS.length)]; s.slogan.classList.remove('swap'); }, 400);
    }, 9000);
    this.keyHandler = (e) => { if (e.target && (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT')) audio.key(); };
    window.addEventListener('keydown', this.keyHandler);
    if (this.day.deskNote) setTimeout(() => this.showDeskNote(), 600);
  }

  stop() {
    clearInterval(this.sloganTimer);
    window.removeEventListener('keydown', this.keyHandler);
    if (this.onResize) window.removeEventListener('resize', this.onResize);
    audio.stopLoop('office');
    if (this.s) this.s.root.remove();
  }

  renderNav(active) {
    const n = this.s.navEl;
    n.innerHTML = '';
    const open = Object.values(this.status).filter((v) => v !== 'Complete').length;
    const unread = this.day.inbox.length - this.read.size;
    const item = (id, label, fn, badge) => el('button', { class: `nav-item ${active === id ? 'active' : ''}`, onclick: () => { audio.click(); fn(); } }, label, badge ? el('span', { class: 'nav-badge' }, String(badge)) : null);
    n.append(
      item('dash', 'Dashboard', () => this.dashboard()),
      item('tickets', 'My Tickets', () => this.dashboard(), open),
      item('inbox', 'Inbox', () => this.inbox(0), unread),
      el('span', { class: 'nav-item disabled', title: 'You do not have access' }, 'Records Vault ', el('span', { html: ICONS.lock })),
      el('span', { class: 'nav-item disabled', title: 'You do not have access' }, 'Personnel ', el('span', { html: ICONS.lock })),
    );
  }

  page(crumbs, ...children) {
    if (this.onResize) { window.removeEventListener('resize', this.onResize); this.onResize = null; }
    const m = this.s.main;
    m.innerHTML = '';
    m.append(el('div', { class: 'crumbs' }, ...crumbs.flatMap((c, i) => [i ? el('span', { class: 'crumb-sep' }, '›') : null, el('span', {}, c)])), ...children);
    window.scrollTo(0, 0);
    this.s.root.scrollTop = 0;
  }

  // ---------- Dashboard ----------
  dashboard() {
    this.renderNav('dash');
    const d = this.day;
    const allDone = Object.values(this.status).every((v) => v === 'Complete');
    const rows = d.tickets.map((t) => el('tr', {},
      el('td', { class: 'mono' }, t.id),
      el('td', {}, el('button', { class: 'link', onclick: () => { audio.click(); this.ticket(t); } }, t.title)),
      el('td', {}, { records: 'Records Correction', mythfact: 'Myth vs. Fact', siting: 'Community Safety' }[t.type]),
      el('td', {}, el('span', { class: `pill pill-${this.status[t.id].toLowerCase()}` }, this.status[t.id])),
      el('td', {}, this.status[t.id] === 'Complete' ? el('span', { class: 'muted' }, 'Reviewed') : el('button', { class: 'btn btn-sm', onclick: () => { audio.click(); this.ticket(t); } }, 'Open'))));
    const brief = el('div', { class: 'alert alert-info' },
      el('div', { class: 'alert-ic', html: ICONS.info }),
      el('div', {}, el('h3', {}, d.briefing.title), ...d.briefing.body.map((b) => el('p', { html: b }))));
    const clock = el('div', { class: 'clockout' },
      el('div', {}, el('b', {}, 'End of shift'), el('div', { class: 'muted' }, allDone ? 'All tickets reviewed. You may clock out.' : 'Complete all tickets to clock out.')),
      el('button', { class: 'btn btn-primary', disabled: !allDone, onclick: () => this.clockOut() }, 'Submit timesheet & clock out'));
    const inboxCard = el('div', { class: 'card' }, el('h3', {}, 'Inbox'),
      el('ul', { class: 'inbox-list' }, ...d.inbox.map((m, i) => el('li', { class: this.read.has(i) ? 'read' : '' }, el('button', { class: 'link', onclick: () => { audio.click(); this.inbox(i); } }, el('span', { class: 'ib-from' }, m.from), el('span', { class: 'ib-sub' }, m.subject))))));
    const trustCard = el('div', { class: 'card card-trust' }, el('h3', {}, 'Your Civic Trust Score'),
      el('div', { class: 'big-score' }, String(this.run.trust), el('span', { class: `badge badge-${trustLabel(this.run.trust).replace(/\s/g, '').toLowerCase()}` }, trustLabel(this.run.trust))),
      el('p', { class: 'muted' }, 'Your score reflects helpfulness, punctuality, word choice and location history. Scores below 300 are reviewed by a Community Safety Ambassador.'));
    const tipCard = el('div', { class: 'card card-tip' }, el('h3', {}, 'Did you know?'), el('p', {}, d.n === 1 ? 'HERD Community Safety Nodes are solar powered, so they never sleep. Neither does safety.' : d.n === 2 ? 'Pigeons have been part of public life for over 5,000 years, and part of the Avian Wellness Program since last night.' : 'Plain Speech Week saves an estimated 4 million unnecessary words per day.'));
    this.page(['Home', 'Dashboard'],
      el('div', { class: 'dash-head' }, el('h1', {}, `Good morning, ${PLAYER.name.split(' ')[0]}.`), el('div', { class: 'dash-date' }, `${d.weekday} · Ward 9 Field Office · Shift ends 5:00 PM`)),
      brief,
      el('div', { class: 'dash-grid' },
        el('div', {},
          el('div', { class: 'card' }, el('h2', {}, 'My Tickets'),
            el('table', { class: 'table' }, el('thead', {}, el('tr', {}, ...['ID', 'Title', 'Type', 'Status', ''].map((h) => el('th', {}, h)))), el('tbody', {}, ...rows))),
          clock),
        el('aside', {}, trustCard, inboxCard, tipCard)));
  }

  inbox(i) {
    this.read.add(i);
    this.renderNav('inbox');
    const m = this.day.inbox[i];
    const list = el('ul', { class: 'inbox-side' }, ...this.day.inbox.map((x, k) => el('li', { class: `${k === i ? 'active' : ''} ${this.read.has(k) ? 'read' : ''}` }, el('button', { class: 'link', onclick: () => { audio.click(); this.inbox(k); } }, el('span', { class: 'ib-from' }, x.from), el('span', { class: 'ib-sub' }, x.subject)))));
    this.page(['Home', 'Inbox'], el('div', { class: 'inbox-view' }, list,
      el('article', { class: 'card mail' }, el('div', { class: 'mail-sub' }, m.subject), el('div', { class: 'mail-from' }, `From: ${m.from}`), el('div', { class: 'mail-body' }, m.body),
        el('button', { class: 'btn', onclick: () => { audio.click(); this.dashboard(); } }, 'Back to dashboard'))));
  }

  showDeskNote() {
    const n = this.day.deskNote;
    const btn = el('button', { class: 'btn btn-primary' }, 'Memorize it, then shred it');
    const wrap = el('div', { class: 'desk-wrap' },
      el('div', { class: 'desk' },
        el('div', { class: 'desk-hint' }, n.hint),
        el('div', { class: 'sticky' }, el('div', { class: 'sticky-text' }, n.text)),
        el('div', { class: 'desk-cap' }, 'Found under your keyboard this morning.'),
        btn));
    btn.addEventListener('click', () => {
      audio.redact();
      wrap.querySelector('.sticky').classList.add('shred');
      setTimeout(() => wrap.remove(), 900);
    });
    this.s.root.append(wrap);
    requestAnimationFrame(() => wrap.classList.add('in'));
    setTimeout(() => btn.focus(), 60);
  }

  ticket(t) {
    this.renderNav('tickets');
    if (this.status[t.id] === 'Complete') { toast(this.toasts, `${t.id} has already been reviewed.`); return; }
    this.status[t.id] = 'In progress';
    if (t.type === 'records') this.records(t);
    else if (t.type === 'mythfact') this.mythfact(t);
    else this.siting(t);
  }

  complete(t) {
    this.status[t.id] = 'Complete';
    this.s.setTrust();
    this.app.persist();
    this.dashboard();
  }

  ticketHead(t, extra) {
    return el('div', { class: 'ticket-head' },
      el('div', {}, el('div', { class: 'ticket-id mono' }, `${t.id} · ${{ records: 'Records Correction', mythfact: 'Myth vs. Fact', siting: 'Community Safety' }[t.type]}`), el('h1', {}, t.title)),
      extra || null);
  }

  // ---------- Records ----------
  records(t) {
    const tokens = [];
    let counter;
    const update = () => {
      const done = tokens.filter((k) => k.done).length;
      counter.innerHTML = `References corrected: <b>${done}</b> of ${tokens.length}`;
      counter.classList.toggle('all', done === tokens.length);
    };
    const mkBody = (text) => {
      const body = el('div', { class: 'doc-body' });
      const parts = text.split(/(\[\[[^\]]+\]\])/);
      for (const part of parts) {
        const m = part.match(/^\[\[([^|]+)\|([^\]]+)\]\]$/);
        if (m) {
          const k = { orig: m[1], fixed: m[2], done: false };
          const redact = m[2].includes('█');
          const span = el('span', { class: 'tok', tabindex: '0', role: 'button' }, m[1]);
          const fix = () => {
            if (k.done) return;
            k.done = true;
            if (redact) {
              span.classList.add('redacted');
              span.innerHTML = `<span class="redact-bar">${m[1]}</span>`;
              audio.redact();
            } else {
              span.classList.add('fixed');
              span.innerHTML = `<s>${m[1]}</s><ins>${m[2]}</ins>`;
              audio.stamp();
            }
            update();
          };
          span.addEventListener('click', fix);
          span.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fix(); } });
          k.fix = fix;
          tokens.push(k);
          body.append(span);
        } else {
          for (const w of part.split(/(\s+)/)) {
            if (!w) continue;
            if (/^\s+$/.test(w)) { body.append(document.createTextNode(w)); continue; }
            const ws = el('span', { class: 'w' }, w);
            ws.addEventListener('click', () => {
              ws.classList.remove('nope');
              void ws.offsetWidth;
              ws.classList.add('nope');
            });
            body.append(ws);
          }
        }
      }
      return body;
    };
    const docs = t.docs.map((d) => el('article', { class: 'doc' },
      el('div', { class: 'doc-meta' }, el('span', { class: 'doc-kind' }, d.kind), el('span', {}, d.date)),
      el('h3', { class: 'doc-title' }, d.title),
      mkBody(d.body)));
    let photo = null;
    if (t.photo) {
      const k = { orig: 'photo', done: false };
      tokens.push(k);
      photo = this.teamPhoto(() => { k.done = true; update(); }, mkBody);
    }
    counter = el('div', { class: 'counter', 'aria-live': 'polite' });
    update();
    const submit = el('button', { class: 'btn btn-primary' }, 'Submit to Clarity Audit');
    submit.addEventListener('click', () => {
      const left = tokens.filter((k) => !k.done).length;
      if (left > 0) {
        this.confirm(`${left} reference${left > 1 ? 's' : ''} still read${left > 1 ? '' : 's'} the old way. Submit anyway?`, 'Clarity Audit samples every submission.', 'Submit as is', () => this.finishRecords(t, tokens));
      } else this.finishRecords(t, tokens);
    });
    this.page(['Home', 'My Tickets', t.id],
      this.ticketHead(t, counter),
      el('div', { class: 'alert alert-brief' }, el('div', { class: 'alert-ic', html: ICONS.ticket }), el('div', { html: t.brief })),
      el('div', { class: 'docs' }, ...docs.slice(0, 1), photo, ...docs.slice(1)),
      el('div', { class: 'ticket-actions' }, el('button', { class: 'btn', onclick: () => { audio.click(); this.dashboard(); } }, 'Save draft'), submit));
  }

  finishRecords(t, tokens) {
    const left = tokens.filter((k) => !k.done).length;
    const done = tokens.length - left;
    this.run.stats.corrections += done;
    if (left === 0) {
      applyDelta(this.run, { trust: 12, humanity: -8, text: `${t.id}: archive aligned` });
      audio.submit();
      toast(this.toasts, `<b>Clarity Audit: approved.</b> The archive has always said this. +12 Civic Trust`, 'good');
    } else {
      applyDelta(this.run, { trust: -28 * left, humanity: 6 * left, text: `${t.id}: ${left} references left uncorrected` });
      audio.error();
      toast(this.toasts, `<b>Clarity Audit: ${left} unresolved reference${left > 1 ? 's' : ''}.</b> This has been noted. −${28 * left} Civic Trust`, 'bad');
    }
    if (t.id === 'T-1101') this.run.choices.grocery = left === 0 ? 'aligned' : 'kept';
    if (t.photo) this.run.choices.dana = tokens[tokens.length - 1].done ? 'removed' : 'kept';
    this.complete(t);
  }

  teamPhoto(onRemove, mkBody) {
    const c = el('canvas', { width: 640, height: 360, class: 'team-photo', tabindex: '0', role: 'img', 'aria-label': 'Team photo. Click the person in the middle to remove them.' });
    const g = c.getContext('2d');
    const people = [
      { name: 'Gil', x: 110, shirt: '#3c4f6e', hair: '#b9b1a3', skin: '#e0b896', h: 1.05 },
      { name: 'Jo', x: 220, shirt: '#2f4a3e', hair: '#5a3a22', skin: '#c58f6a', h: 0.96 },
      { name: 'Dana', x: 320, shirt: '#8a3d52', hair: '#1f1813', skin: '#a86f4d', h: 0.98, dana: true },
      { name: 'Sam', x: 420, shirt: '#7d6a35', hair: '#3a2c22', skin: '#d4a07c', h: 1.0 },
      { name: 'Marcus', x: 530, shirt: '#5b6b7a', hair: '#151515', skin: '#8a5a3c', h: 1.02 },
    ];
    let danaA = 1, plant = 0, removed = false;
    const draw = () => {
      // A slightly faded park snapshot.
      const sky = g.createLinearGradient(0, 0, 0, 220);
      sky.addColorStop(0, '#cfd9df'); sky.addColorStop(1, '#e8e2d2');
      g.fillStyle = sky; g.fillRect(0, 0, 640, 360);
      g.fillStyle = '#7d9a6a'; g.fillRect(0, 220, 640, 140);
      for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? '#5f7d52' : '#6b8a5c'; g.beginPath(); g.arc(30 + i * 75, 190, 55, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = '#e9e4d6'; g.fillRect(60, 70, 520, 34);
      g.fillStyle = '#1b2f52'; g.font = '800 20px "Public Sans", sans-serif'; g.textAlign = 'center';
      g.fillText('WARD 9 CLEANUP DAY · WE KEEP IT CLEAN', 320, 94);
      for (const p of people) {
        const a = p.dana ? danaA : 1;
        if (a <= 0) continue;
        g.globalAlpha = a;
        const top = 150 - (p.h - 1) * 60;
        g.fillStyle = p.shirt; g.beginPath(); g.roundRect(p.x - 34, top + 58, 68, 120, 18); g.fill();
        g.fillStyle = '#2b2e36'; g.fillRect(p.x - 28, top + 170, 24, 80); g.fillRect(p.x + 4, top + 170, 24, 80);
        g.fillStyle = p.skin; g.beginPath(); g.arc(p.x, top + 34, 27, 0, Math.PI * 2); g.fill();
        g.fillStyle = p.hair; g.beginPath(); g.arc(p.x, top + 26, 27, Math.PI * 1.05, Math.PI * 1.95); g.fill();
        g.fillStyle = '#1b1b1b'; g.beginPath(); g.arc(p.x - 9, top + 36, 2.6, 0, Math.PI * 2); g.arc(p.x + 9, top + 36, 2.6, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#1b1b1b'; g.lineWidth = 2; g.beginPath(); g.arc(p.x, top + 42, 9, 0.2, Math.PI - 0.2); g.stroke();
        g.globalAlpha = 1;
      }
      if (plant > 0) {
        g.globalAlpha = plant;
        g.fillStyle = '#8a5a3c'; g.beginPath(); g.moveTo(296, 330); g.lineTo(344, 330); g.lineTo(336, 280); g.lineTo(304, 280); g.closePath(); g.fill();
        for (let i = 0; i < 14; i++) { g.fillStyle = i % 2 ? '#3f6b3a' : '#4f7f45'; g.beginPath(); g.ellipse(320 + Math.sin(i * 1.7) * 30, 250 - i * 9, 16, 9, i, 0, Math.PI * 2); g.fill(); }
        g.globalAlpha = 1;
      }
      // Film grain and vignette.
      g.fillStyle = 'rgba(80,60,30,0.07)'; g.fillRect(0, 0, 640, 360);
      const v = g.createRadialGradient(320, 180, 120, 320, 180, 420); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.35)');
      g.fillStyle = v; g.fillRect(0, 0, 640, 360);
      if (!removed && hover) { g.strokeStyle = '#b3261e'; g.lineWidth = 3; g.setLineDash([8, 6]); g.strokeRect(274, 100, 92, 250); g.setLineDash([]); }
    };
    let hover = false;
    const remove = () => {
      if (removed) return;
      removed = true;
      audio.redact();
      const t0 = performance.now();
      const step = (now) => {
        const k = Math.min(1, (now - t0) / 1100);
        danaA = 1 - k;
        plant = Math.max(0, (k - 0.4) / 0.6);
        draw();
        if (k < 1) requestAnimationFrame(step);
        else { status.textContent = 'Subject removed. Background reconstructed: ficus.'; onRemove(); }
      };
      requestAnimationFrame(step);
    };
    const inDana = (e) => {
      const r = c.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * 640, y = ((e.clientY - r.top) / r.height) * 360;
      return x > 274 && x < 366 && y > 100 && y < 350;
    };
    c.addEventListener('mousemove', (e) => { const h = inDana(e); if (h !== hover) { hover = h; c.style.cursor = h && !removed ? 'pointer' : 'default'; draw(); } });
    c.addEventListener('mouseleave', () => { hover = false; draw(); });
    c.addEventListener('click', (e) => { if (inDana(e)) remove(); });
    c.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); remove(); } });
    const status = el('div', { class: 'photo-status' }, 'Click the subject to remove them from the photo.');
    draw();
    return el('figure', { class: 'doc photo-doc' }, el('div', { class: 'doc-meta' }, el('span', { class: 'doc-kind' }, 'Team photo'), el('span', {}, 'last month')), c, el('figcaption', {}, mkBody('Left to right: Gil Bratton, Jo Pell, [[Dana Ruiz|a ficus]], Sam Whitlow, Marcus Hale.')), status);
  }

  // ---------- Myth vs. Fact ----------
  mythfact(t) {
    const picks = t.slots.map(() => 0);
    const preview = el('div', { class: 'mf-fact-text' });
    const risk = el('div', { class: 'mf-risk' });
    const render = () => {
      let s = t.template;
      picks.forEach((p, i) => { s = s.replace(`{${i}}`, `<mark>${t.slots[i][p].t}</mark>`); });
      preview.innerHTML = s;
      const truths = picks.filter((p, i) => t.slots[i][p].k === 'truth').length;
      risk.className = `mf-risk risk-${truths === 0 ? 'low' : truths === 1 ? 'mid' : 'high'}`;
      risk.innerHTML = `<span>Clarity Audit risk</span><b>${truths === 0 ? 'Low' : truths === 1 ? 'Moderate' : 'High'}</b>`;
    };
    const selects = t.slots.map((opts, i) => {
      const sel = el('select', { class: 'select', 'aria-label': `Phrase ${i + 1}` }, ...opts.map((o, k) => el('option', { value: String(k) }, o.t)));
      sel.addEventListener('change', () => { picks[i] = Number(sel.value); audio.click(); render(); });
      return el('label', { class: 'mf-slot' }, el('span', { class: 'mf-slot-n' }, `Phrase ${i + 1}`), sel);
    });
    render();
    const publish = el('button', { class: 'btn btn-primary' }, 'Publish to ward9.gov');
    publish.addEventListener('click', () => {
      const truths = picks.filter((p, i) => t.slots[i][p].k === 'truth').length;
      const party = picks.length - truths;
      this.run.stats.truths += truths;
      const dT = party * 5 - truths * 16, dH = truths * 7 - party * 3;
      applyDelta(this.run, { trust: dT, humanity: dH, text: `${t.id}: published` });
      this.run.choices[`mf${this.run.day}`] = picks.slice();
      card.classList.add('stamped');
      audio.stamp();
      setTimeout(() => {
        if (truths) toast(this.toasts, `<b>Published.</b> Clarity Audit flagged ${truths} phrase${truths > 1 ? 's' : ''} for tone. ${dT >= 0 ? '+' : '−'}${Math.abs(dT)} Civic Trust`, 'warn');
        else toast(this.toasts, `<b>Published.</b> 11,402 residents reassured. +${dT} Civic Trust`, 'good');
        this.complete(t);
      }, 900);
    });
    const card = el('div', { class: 'mf-card' },
      el('div', { class: 'mf-card-head' }, el('span', { html: sealSVG(28, 'mf') }), 'ward9.gov · Myth vs. Fact'),
      el('div', { class: 'mf-row mf-myth' }, el('span', { class: 'mf-tag', html: `${ICONS.x} MYTH` }), el('div', {}, t.myth)),
      el('div', { class: 'mf-row mf-fact' }, el('span', { class: 'mf-tag', html: `${ICONS.check} FACT` }), preview),
      el('div', { class: 'mf-stamp' }, 'PUBLISHED'));
    this.page(['Home', 'My Tickets', t.id],
      this.ticketHead(t),
      el('div', { class: 'mf-grid' },
        el('div', {},
          el('div', { class: 'card inquiry' }, el('div', { class: 'inq-from' }, `Citizen inquiry · ${t.inquiry.from}`), el('blockquote', {}, `“${t.inquiry.text}”`), el('div', { class: 'muted' }, 'Received via CivicConnect. The resident has been thanked.')),
          el('div', { class: 'card' }, el('h3', {}, 'Compose the official fact'), el('p', { class: 'muted' }, 'Choose from approved phrasing. Free text is not available at your grade.'), ...selects, risk,
            el('div', { class: 'mf-read' }, el('span', {}, 'Readability'), el('b', {}, 'Grade 6'), el('span', { html: ICONS.check })))),
        el('div', {}, el('div', { class: 'mf-preview-label' }, 'Live preview'), card)),
      el('div', { class: 'ticket-actions' }, el('button', { class: 'btn', onclick: () => { audio.click(); this.dashboard(); } }, 'Save draft'), publish));
  }

  // ---------- HERD siting ----------
  siting(t) {
    const map = this.app.map;
    const night = this.day.night;
    const pre = (night.preNodes || []).map((p) => { const s = map.siteByLabel(p.label); return s ? { siteId: s.id, dir: p.dir, kind: 'city' } : null; }).filter(Boolean);
    const prior = this.run.nodes.map((n) => ({ ...n, kind: 'prior' }));
    const existing = [...pre, ...prior];
    const placed = [];
    const used = new Set(existing.map((n) => n.siteId));
    const base = coverage(map, existing, t.corridors, t.alleys);
    const best = greedyBest(map, existing, t.units, t.corridors, t.alleys);
    const target = Math.floor((base.pct + 0.66 * (best.pct - base.pct)) * 100);
    this.sitingDebug = { best, existing, t, place: (siteId, dir) => { placed.push({ siteId, dir }); draw(); } };
    const wrapEl = el('div', { class: 'gis-wrap' });
    const c = el('canvas', { class: 'gis-canvas' });
    wrapEl.append(c);
    const g = c.getContext('2d');
    let s = 10;
    let hover = null;
    const cov = el('div', { class: 'cov' });
    const list = el('ol', { class: 'node-list' });
    const units = el('div', { class: 'units' });
    const submit = el('button', { class: 'btn btn-primary' }, 'Submit siting plan');
    const allNodes = () => [...existing, ...placed];
    const allowed = (site) => !used.has(site.id) && (!site.alley || t.alleys);

    const draw = () => {
      const cv = coverage(map, allNodes(), t.corridors, t.alleys);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      c.width = W * s * dpr; c.height = H * s * dpr;
      c.style.width = `${W * s}px`; c.style.height = `${H * s}px`;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawGIS(g, map, s, { corridors: t.corridors, alleys: t.alleys, covered: cv.covered });
      // Available sites.
      for (const site of map.poleSites) {
        if (!allowed(site) && !placed.some((p) => p.siteId === site.id)) continue;
        if (placed.some((p) => p.siteId === site.id)) continue;
        g.fillStyle = site.alley ? 'rgba(140,60,140,0.55)' : 'rgba(80,80,80,0.45)';
        g.beginPath(); g.arc((site.x / T) * s, (site.y / T) * s, Math.max(2.5, s * 0.28), 0, Math.PI * 2); g.fill();
      }
      for (const n of existing) {
        const site = map.siteById(n.siteId);
        drawConeGIS(g, map, s, site, n.dir, { fill: n.kind === 'city' ? 'rgba(90,90,90,0.16)' : 'rgba(29,58,99,0.16)', stroke: n.kind === 'city' ? 'rgba(90,90,90,0.4)' : 'rgba(29,58,99,0.45)' });
        drawPin(g, (site.x / T) * s, (site.y / T) * s, s, { color: n.kind === 'city' ? '#777' : '#4a6a96' });
      }
      placed.forEach((n, i) => {
        const site = map.siteById(n.siteId);
        drawConeGIS(g, map, s, site, n.dir, { fill: 'rgba(29,58,99,0.26)', stroke: 'rgba(29,58,99,0.85)' });
        drawPin(g, (site.x / T) * s, (site.y / T) * s, s, { color: '#1d3a63', label: String(i + 1), r: 0.7 });
      });
      if (hover) {
        const pl = placed.find((p) => p.siteId === hover.id);
        if (!pl && allowed(hover) && placed.length < t.units) drawConeGIS(g, map, s, hover, hover.dirs[0], { fill: 'rgba(29,58,99,0.12)', stroke: 'rgba(29,58,99,0.5)' });
        g.strokeStyle = '#1d3a63'; g.lineWidth = 2;
        g.beginPath(); g.arc((hover.x / T) * s, (hover.y / T) * s, s * 0.9, 0, Math.PI * 2); g.stroke();
      }
      const home = map.landmarks.home;
      drawPin(g, (home.x / T) * s, (home.y / T) * s, s, { color: '#2e6b3e', label: 'R', r: 0.75 });
      g.fillStyle = '#2e6b3e'; g.font = `700 ${Math.max(9, s)}px "Public Sans", sans-serif`; g.textAlign = 'left';
      g.fillText('Residence of record: Whitlow, S.', (home.x / T) * s + s, (home.y / T) * s + s * 2.2);
      // Sidebar.
      const pct = Math.round(cv.pct * 100);
      cov.innerHTML = `<div class="cov-top"><span>Corridor coverage</span><b>${pct}%</b></div><div class="cov-bar"><div class="cov-fill" style="width:${pct}%"></div><div class="cov-target" style="left:${target}%"></div></div><div class="cov-foot ${pct >= target ? 'ok' : ''}">Target ≥ ${target}% ${pct >= target ? '· Meets directive' : ''}</div>`;
      units.innerHTML = `<b>${t.units - placed.length}</b> of ${t.units} nodes left to place`;
      list.innerHTML = '';
      placed.forEach((n, i) => {
        const site = map.siteById(n.siteId);
        const dirName = { 0: 'east', 1: 'south', 2: 'west', 3: 'north' }[Math.round(((n.dir % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / (Math.PI / 2)) % 4];
        list.append(el('li', {}, el('div', { class: 'nl-name' }, site.label), el('div', { class: 'nl-dir' }, `Facing ${dirName}`),
          el('div', { class: 'nl-btns' },
            el('button', { class: 'btn btn-sm', onclick: () => { rotate(n); } }, 'Rotate'),
            el('button', { class: 'btn btn-sm btn-ghost', onclick: () => { removeN(n); } }, 'Remove'))));
      });
      submit.disabled = !(placed.length === t.units && pct >= target);
      this.sitingPct = pct;
    };
    const rotate = (n) => {
      const site = map.siteById(n.siteId);
      const i = site.dirs.findIndex((d) => Math.abs(d - n.dir) < 0.01);
      n.dir = site.dirs[(i + 1) % site.dirs.length];
      audio.click();
      draw();
    };
    const removeN = (n) => { placed.splice(placed.indexOf(n), 1); audio.click(); draw(); refreshPicker(); };
    // Keyboard route: pick a pole from a list.
    const picker = el('select', { class: 'select', 'aria-label': 'Available poles' });
    const placeBtn = el('button', { class: 'btn btn-sm', type: 'button' }, 'Place node');
    const refreshPicker = () => {
      picker.innerHTML = '';
      for (const site of map.poleSites) {
        if (!allowed(site) || placed.some((p) => p.siteId === site.id)) continue;
        picker.append(el('option', { value: site.id }, site.label));
      }
    };
    placeBtn.addEventListener('click', () => {
      const site = map.siteById(picker.value);
      if (!site) return;
      if (placed.length >= t.units) { toast(this.toasts, 'All nodes are placed. Remove one to move it.', 'warn'); audio.error(); return; }
      placed.push({ siteId: site.id, dir: site.dirs[0] });
      audio.stamp();
      draw();
      refreshPicker();
    });
    refreshPicker();
    const siteAt = (e) => {
      const r = c.getBoundingClientRect();
      const tx = ((e.clientX - r.left) / r.width) * W, ty = ((e.clientY - r.top) / r.height) * H;
      let bestS = null, bd = 1.4;
      for (const site of map.poleSites) {
        const d = Math.hypot(site.x / T - tx, site.y / T - ty);
        if (d < bd && (allowed(site) || placed.some((p) => p.siteId === site.id))) { bd = d; bestS = site; }
      }
      return bestS;
    };
    c.addEventListener('mousemove', (e) => { const h = siteAt(e); if (h !== hover) { hover = h; c.style.cursor = h ? 'pointer' : 'default'; draw(); } });
    c.addEventListener('mouseleave', () => { hover = null; draw(); });
    c.addEventListener('contextmenu', (e) => { e.preventDefault(); const h = siteAt(e); const n = h && placed.find((p) => p.siteId === h.id); if (n) removeN(n); });
    c.addEventListener('click', (e) => {
      const h = siteAt(e);
      if (!h) return;
      const n = placed.find((p) => p.siteId === h.id);
      if (n) { if (e.shiftKey) removeN(n); else rotate(n); return; }
      if (placed.length >= t.units) { toast(this.toasts, 'All nodes are placed. Remove one to move it.', 'warn'); audio.error(); return; }
      placed.push({ siteId: h.id, dir: h.dirs[0] });
      audio.stamp();
      draw();
      refreshPicker();
    });
    submit.addEventListener('click', () => {
      for (const n of placed) this.run.nodes.push({ siteId: n.siteId, dir: n.dir, day: this.run.day });
      const pct = this.sitingPct;
      const over = pct - target;
      const dT = 10 + Math.min(10, over);
      applyDelta(this.run, { trust: dT, humanity: -6, text: `${t.id}: ${t.units} HERD nodes sited` });
      audio.submit();
      toast(this.toasts, `<b>Siting plan approved.</b> Installation crews dispatched. Nodes go live at 11:00 PM. +${dT} Civic Trust`, 'good');
      this.complete(t);
    });
    this.page(['Home', 'My Tickets', t.id],
      this.ticketHead(t, units),
      el('div', { class: 'alert alert-brief' }, el('div', { class: 'alert-ic', html: ICONS.ticket }), el('div', { html: t.brief })),
      el('div', { class: 'siting' },
        wrapEl,
        el('aside', { class: 'siting-side' },
          el('div', { class: 'memory-note' }, el('div', { class: 'mn-k' }, 'What you remember'), el('div', { class: 'mn-t' }, { 1: 'Lost & Found bin, behind Suds & Sundries. Tonight.', 2: 'Library book drop. Tomorrow night.', 3: 'Print Works, loading dock. 3 AM.' }[this.run.day])),
          el('div', { class: 'card' }, cov),
          el('div', { class: 'card' }, el('h3', {}, 'Your placements'), list, el('p', { class: 'muted small' }, 'Click a grey pole to place a node. Click a placed node to rotate it. Right-click (or Shift-click) to remove it.'),
            el('div', { class: 'picker' }, picker, placeBtn)),
          el('div', { class: 'card legend' }, el('h3', {}, 'Legend'),
            el('div', {}, el('i', { class: 'sw sw-corr' }), 'Priority corridor'),
            el('div', {}, el('i', { class: 'sw sw-cov' }), 'Covered corridor'),
            el('div', {}, el('i', { class: 'sw sw-pole' }), 'Available pole'),
            t.alleys ? el('div', {}, el('i', { class: 'sw sw-alley' }), 'Alley pole (new)') : null,
            el('div', {}, el('i', { class: 'sw sw-prior' }), 'Installed (your earlier work)'),
            el('div', {}, el('i', { class: 'sw sw-city' }), 'Installed (city)')),
          el('div', { class: 'ticket-actions' }, submit))));
    const fit = () => {
      const avail = wrapEl.clientWidth || 900;
      s = clamp(Math.floor(avail / W), 6, 12);
      draw();
    };
    requestAnimationFrame(fit);
    this.onResize = fit;
    window.addEventListener('resize', fit);
    draw();
  }

  // ---------- Misc ----------
  confirm(title, body, okLabel, onOk) {
    const ok = el('button', { class: 'btn btn-primary' }, okLabel);
    const cancel = el('button', { class: 'btn' }, 'Go back');
    const wrap = el('div', { class: 'pace-modal-wrap' }, el('div', { class: 'pace-modal', role: 'dialog', 'aria-modal': 'true' }, el('div', { class: 'pm-ic', html: ICONS.warn }), el('h3', {}, title), el('p', {}, body), el('div', { class: 'choice-row' }, cancel, ok)));
    ok.addEventListener('click', () => { wrap.remove(); onOk(); });
    cancel.addEventListener('click', () => { audio.click(); wrap.remove(); });
    this.s.root.append(wrap);
    setTimeout(() => cancel.focus(), 30);
  }

  buildAssistant() {
    const panel = el('div', { class: 'assist-panel', role: 'dialog', 'aria-label': 'PACE Assistant' });
    const log = el('div', { class: 'assist-log' }, el('div', { class: 'assist-msg bot' }, `Hi ${PLAYER.name.split(' ')[0]}! I’m the PACE Assistant. How can I help you be helpful today?`));
    const qs = el('div', { class: 'assist-qs' }, ...ASSIST.map((x) => el('button', { class: 'assist-q', onclick: () => {
      audio.click();
      log.append(el('div', { class: 'assist-msg me' }, x.q));
      const typing = el('div', { class: 'assist-msg bot typing' }, '…');
      log.append(typing);
      log.scrollTop = log.scrollHeight;
      setTimeout(() => { typing.classList.remove('typing'); typing.textContent = x.a; audio.notify(); log.scrollTop = log.scrollHeight; }, 900);
    } }, x.q)));
    panel.append(el('div', { class: 'assist-head' }, 'PACE Assistant', el('button', { class: 'assist-x', 'aria-label': 'Close', html: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>', onclick: () => wrap.classList.remove('open') })), log, qs);
    const btn = el('button', { class: 'assist-btn', onclick: () => { audio.click(); wrap.classList.toggle('open'); } }, el('span', { html: ICONS.chat }), 'Ask PACE');
    const wrap = el('div', { class: 'assist' }, panel, btn);
    return wrap;
  }

  clockOut() {
    audio.submit();
    const r = this.run;
    const card = el('div', { class: 'pace-modal clock-modal', role: 'dialog' },
      el('div', { html: sealSVG(48, 'clk') }),
      el('h3', {}, 'Timesheet submitted'),
      el('p', {}, `${this.day.weekday}, 5:00 PM. Three tickets reviewed. Thank you for your service, ${PLAYER.name.split(' ')[0]}.`),
      el('p', { class: 'muted' }, 'Your commute home has been logged. Your evening is your own, within the guidelines.'),
      el('div', { class: 'choice-row' }, el('button', { class: 'btn btn-primary', onclick: () => { wrap.remove(); this.app.endDay(); } }, 'Go home')));
    const wrap = el('div', { class: 'pace-modal-wrap' }, card);
    this.s.root.append(wrap);
    setTimeout(() => card.querySelector('.btn-primary').focus(), 30);
  }
}

// ---------- Day 4: the exit interview ----------
export class InterviewScene {
  constructor(app, run) { this.app = app; this.run = run; }

  start() {
    const s = shell(this.app, this.run, {});
    this.s = s;
    this.app.layer.append(s.root);
    this.app.setMode('day');
    s.navEl.append(el('span', { class: 'nav-item active' }, 'Wellness Inspection'), el('span', { class: 'nav-item disabled' }, 'Dashboard ', el('span', { html: ICONS.lock })), el('span', { class: 'nav-item disabled' }, 'Inbox ', el('span', { html: ICONS.lock })));
    s.root.classList.add('interview');
    audio.playMusic('interview');
    const flagged = el('div', { class: 'flagged', 'aria-live': 'polite' });
    const ta = el('textarea', { class: 'input', rows: '4', placeholder: 'Please use approved words.' });
    ta.addEventListener('input', () => {
      const words = (ta.value.toLowerCase().match(/[a-z']+/g) || []);
      const hits = [...new Set(words.filter((w) => RETIRED_WORDS.some((r) => w === r || w === `${r}s` || w === `${r}ed` || w === `${r}ing` || w === `${r}ly`)))];
      flagged.innerHTML = hits.length ? `${ICONS.warn} Retired words detected: <b>${hits.join(', ')}</b>. They have been noted.` : '';
    });
    const radios = ['$120', '$80', 'It has always been $80'].map((v, i) => el('label', { class: 'radio' }, el('input', { type: 'radio', name: 'gc', value: String(i) }), el('span', {}, v)));
    const name = el('input', { class: 'input', type: 'text', placeholder: 'First and last name', 'aria-label': 'Colleague name' });
    const none = el('input', { type: 'checkbox' });
    const submit = el('button', { class: 'btn btn-primary', type: 'button' }, 'Submit self-assessment');
    submit.addEventListener('click', () => {
      const v = name.value.trim();
      const gc = (radios.find((r) => r.querySelector('input').checked) || null);
      const words = (ta.value.toLowerCase().match(/[a-z']+/g) || []);
      const retired = words.filter((w) => RETIRED_WORDS.includes(w)).length;
      this.run.choices.interview = { name: v, none: none.checked, gc: gc ? gc.querySelector('input').value : null, retired, text: ta.value.slice(0, 400) };
      const betray = !none.checked && /\bjo\b|pell/i.test(v);
      audio.stamp();
      this.app.ending(betray ? 'betrayed' : 'refused');
    });
    s.main.append(
      el('div', { class: 'crumbs' }, el('span', {}, 'Home'), el('span', { class: 'crumb-sep' }, '›'), el('span', {}, 'Wellness Inspection')),
      el('div', { class: 'interview-head' }, el('div', { class: 'mono muted' }, 'Form DPA-1984-E · Thursday, 9:00 AM'), el('h1', {}, 'Annual Loyalty Self-Assessment'),
        el('p', {}, `Good morning, ${PLAYER.name.split(' ')[0]}. Your desk was inspected overnight as part of a routine wellness check. Before your badge can be re-enabled, please complete the following self-assessment. This will only take a moment of your life.`)),
      el('div', { class: 'alert alert-warn' }, el('div', { class: 'alert-ic', html: ICONS.warn }), el('div', {}, el('b', {}, 'Your access is temporarily limited.'), el('p', {}, `Civic Trust Score: ${this.run.trust} (${trustLabel(this.run.trust)}). A Community Safety Ambassador is waiting outside the room. He is very patient.`))),
      el('form', { class: 'form', onsubmit: (e) => e.preventDefault() },
        el('fieldset', {}, el('legend', {}, '1. In your own words, describe your relationship with the Department.'), ta, flagged),
        el('fieldset', {}, el('legend', {}, '2. On Monday, the Household Grocery Credit was:'), ...radios),
        el('fieldset', {}, el('legend', {}, '3. Please name any colleague who has expressed unapproved sentiments.'), name, el('label', { class: 'check' }, none, el('span', {}, 'I have no names to report.'))),
        el('div', { class: 'ticket-actions' }, submit)));
    setTimeout(() => ta.focus(), 400);
  }

  stop() { if (this.s) this.s.root.remove(); }
}
