// The Department's seal: an eye in a laurel ring. Drawn as inline SVG.
export function sealSVG(size = 56, id = 'seal') {
  return `<svg class="seal" width="${size}" height="${size}" viewBox="0 0 120 120" role="img" aria-label="Seal of the Department of Public Affairs">
  <defs><path id="${id}-ring" d="M60,60 m-44,0 a44,44 0 1,1 88,0 a44,44 0 1,1 -88,0"/></defs>
  <circle cx="60" cy="60" r="58" fill="#1b2f52"/>
  <circle cx="60" cy="60" r="54" fill="none" stroke="#c9b37e" stroke-width="2"/>
  <circle cx="60" cy="60" r="36" fill="#f3efe4" stroke="#c9b37e" stroke-width="2"/>
  <text font-family="Public Sans, sans-serif" font-size="9.2" font-weight="700" letter-spacing="1.6" fill="#f3efe4"><textPath href="#${id}-ring" startOffset="2%">DEPARTMENT · OF · PUBLIC · AFFAIRS · WARD · 9 ·</textPath></text>
  <g stroke="#3d6b3a" stroke-width="2.2" fill="none" stroke-linecap="round">
    <path d="M36,74 q-6,-16 4,-30"/><path d="M84,74 q6,-16 -4,-30"/>
  </g>
  <g fill="#4f7d47">
    <ellipse cx="34" cy="66" rx="4" ry="2" transform="rotate(-60 34 66)"/><ellipse cx="34" cy="56" rx="4" ry="2" transform="rotate(-80 34 56)"/><ellipse cx="38" cy="47" rx="4" ry="2" transform="rotate(-110 38 47)"/>
    <ellipse cx="86" cy="66" rx="4" ry="2" transform="rotate(60 86 66)"/><ellipse cx="86" cy="56" rx="4" ry="2" transform="rotate(80 86 56)"/><ellipse cx="82" cy="47" rx="4" ry="2" transform="rotate(110 82 47)"/>
  </g>
  <path d="M40,60 q20,-20 40,0 q-20,20 -40,0z" fill="#ffffff" stroke="#1b2f52" stroke-width="2.4"/>
  <circle cx="60" cy="60" r="8" fill="#1b2f52"/>
  <circle cx="57.5" cy="57.5" r="2.4" fill="#f3efe4"/>
  <path d="M52,82 h16" stroke="#1b2f52" stroke-width="2"/>
  <text x="60" y="94" text-anchor="middle" font-family="Merriweather, serif" font-size="7" fill="#1b2f52" font-weight="700">TRVST THE RECORD</text>
</svg>`;
}

export function flagSVG() {
  return `<svg width="16" height="11" viewBox="0 0 16 11" aria-hidden="true"><rect width="16" height="11" fill="#e8e4d8"/><rect y="0" width="16" height="1.6" fill="#8a2b2b"/><rect y="3.2" width="16" height="1.6" fill="#8a2b2b"/><rect y="6.4" width="16" height="1.6" fill="#8a2b2b"/><rect y="9.4" width="16" height="1.6" fill="#8a2b2b"/><rect width="7" height="6" fill="#1b2f52"/><circle cx="3.5" cy="3" r="1.6" fill="#e8e4d8"/><circle cx="3.5" cy="3" r="0.7" fill="#1b2f52"/></svg>`;
}

export const ICONS = {
  check: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#2e7d32"/><path d="M6.5 12.5l3.5 3.5 7.5-8" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  x: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#b3261e"/><path d="M8 8l8 8M16 8l-8 8" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>',
  info: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#1b4f8a"/><rect x="11" y="10" width="2" height="7" fill="#fff"/><rect x="11" y="6.5" width="2" height="2" fill="#fff"/></svg>',
  warn: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 2l11 20H1z" fill="#d9a400"/><rect x="11" y="9" width="2" height="7" fill="#1b1b1b"/><rect x="11" y="17.5" width="2" height="2" fill="#1b1b1b"/></svg>',
  mail: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 6l9 7 9-7" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  ticket: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M3 6h18v4a2 2 0 000 4v4H3v-4a2 2 0 000-4z" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  pin: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 2a7 7 0 00-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 00-7-7z" fill="currentColor"/><circle cx="12" cy="9" r="2.6" fill="#fff"/></svg>',
  lock: '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2" fill="currentColor"/><path d="M8 10V7a4 4 0 018 0v3" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  chat: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M3 5h18v11H9l-5 4v-4H3z" fill="currentColor"/></svg>',
};
