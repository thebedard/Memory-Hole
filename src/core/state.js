// Run state, meters and browser-storage save. Storage can fail (private windows, previews),
// so every access is wrapped and the game runs without it.

const KEY = 'memoryhole.save.v1';
const SETTINGS_KEY = 'memoryhole.settings.v1';

export const TRUST_START = 742;
export const TRUST_TAKEN = 300;
export const HUMANITY_START = 50;

export function newRun() {
  return {
    day: 1,
    phase: 'day', // day | night | interview | ending
    trust: TRUST_START,
    humanity: HUMANITY_START,
    nodes: [], // { siteId, dir, day }
    evidence: [],
    log: [], // { day, text, trust, humanity }
    choices: {},
    grocery: { day1: 120 },
    joMet: false,
    ending: null,
    stats: { captures: 0, caught: 0, pings: 0, corrections: 0, truths: 0 },
  };
}

export function applyDelta(run, { trust = 0, humanity = 0, text = '' }) {
  run.trust = Math.max(0, Math.min(999, Math.round(run.trust + trust)));
  run.humanity = Math.max(0, Math.min(100, Math.round(run.humanity + humanity)));
  if (text) run.log.push({ day: run.day, phase: run.phase, text, trust, humanity });
}

export function trustLabel(t) {
  if (t >= 720) return 'Excellent';
  if (t >= 620) return 'Very Good';
  if (t >= 520) return 'Good';
  if (t >= 420) return 'Fair';
  if (t >= TRUST_TAKEN) return 'Under Review';
  return 'Deactivated';
}

export function save(run) {
  try { localStorage.setItem(KEY, JSON.stringify(run)); } catch { /* storage unavailable */ }
}

export function load() {
  try {
    const s = localStorage.getItem(KEY);
    if (!s) return null;
    const run = JSON.parse(s);
    if (!run || typeof run.day !== 'number') return null;
    return run;
  } catch {
    return null;
  }
}

export function clearSave() {
  try { localStorage.removeItem(KEY); } catch { /* storage unavailable */ }
}

export const DEFAULT_SETTINGS = { master: 0.8, music: 0.6, sfx: 0.85, reducedMotion: false, showCones: true, textScale: 1 };

export function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
    return { ...DEFAULT_SETTINGS, ...(s || {}) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* storage unavailable */ }
}
