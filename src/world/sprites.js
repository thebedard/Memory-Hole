// Live-drawn actors: the player, Ambassadors, pigeon drones, HERD poles, doorbells.
import { roundRect } from './art.js';

function shadow(g, x, y, rx, ry, a = 0.38) {
  g.fillStyle = `rgba(0,0,0,${a})`;
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  g.fill();
}

// A top-down person. opts: body, accent, head, hood, scale, phone, vest, cap, light (flashlight)
export function drawPerson(g, p, opts) {
  const s = opts.scale || 1;
  const phase = p.walkPhase || 0;
  const moving = p.speedNorm || 0;
  const crouch = p.mode === 'sneak' ? 0.86 : 1;
  g.save();
  g.translate(p.x, p.y);
  shadow(g, 3, 4, 12 * s, 9 * s, opts.hiddenAlpha ? 0.2 : 0.38);
  g.rotate(p.angle);
  g.scale(s * crouch, s * crouch);
  const stride = Math.sin(phase) * 6.5 * moving;
  // Legs.
  g.fillStyle = opts.legs || '#1f2228';
  roundRect(g, -3 + stride, -7, 9, 5.5, 2.5); g.fill();
  roundRect(g, -3 - stride, 1.5, 9, 5.5, 2.5); g.fill();
  // Shoes.
  g.fillStyle = '#0d0e10';
  g.fillRect(4 + stride, -6.5, 2.5, 4.5);
  g.fillRect(4 - stride, 2, 2.5, 4.5);
  // Arms swing opposite the legs.
  const arm = -stride * 0.8;
  g.fillStyle = opts.body;
  g.beginPath(); g.ellipse(1 + arm, -10.5, 4.6, 3.2, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(1 - arm, 10.5, 4.6, 3.2, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = opts.hands || '#c79b7a';
  g.beginPath(); g.arc(5 + arm, -10.5, 2.3, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(5 - arm, 10.5, 2.3, 0, Math.PI * 2); g.fill();
  // Torso.
  const grad = g.createLinearGradient(-6, -10, 6, 10);
  grad.addColorStop(0, opts.bodyLight || opts.body);
  grad.addColorStop(1, opts.body);
  g.fillStyle = grad;
  g.beginPath(); g.ellipse(0, 0, 7, 11.5, 0, 0, Math.PI * 2); g.fill();
  if (opts.vest) {
    g.fillStyle = opts.vest;
    g.beginPath(); g.ellipse(-0.5, 0, 5.8, 10, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#e9eee8';
    g.fillRect(-4, -9, 1.6, 18);
    g.fillRect(1.6, -9, 1.6, 18);
  }
  // Head.
  if (opts.hood) {
    g.fillStyle = opts.hood;
    g.beginPath(); g.ellipse(-1.5, 0, 7.4, 6.8, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = opts.head || '#b88a6a';
    g.beginPath(); g.ellipse(2.2, 0, 3.4, 3.8, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.beginPath(); g.ellipse(-2.5, 0, 4.4, 5, 0, 0, Math.PI * 2); g.fill();
  } else {
    g.fillStyle = opts.hair || '#2b2420';
    g.beginPath(); g.arc(0, 0, 6, 0, Math.PI * 2); g.fill();
    if (opts.cap) {
      g.fillStyle = opts.cap;
      g.beginPath(); g.arc(-0.5, 0, 6.3, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#10141c';
      g.beginPath(); g.ellipse(5.5, 0, 3.2, 5.2, 0, -Math.PI / 2, Math.PI / 2); g.fill();
      g.fillStyle = '#d9c35a';
      g.beginPath(); g.arc(-0.5, 0, 1.6, 0, Math.PI * 2); g.fill();
    }
  }
  if (opts.phone) {
    g.fillStyle = '#0e1116';
    g.fillRect(6.5 + arm, -13.5, 5, 3.4);
    g.fillStyle = 'rgba(160,220,255,0.95)';
    g.fillRect(7.1 + arm, -13, 3.8, 2.4);
  }
  if (opts.flashlight) {
    g.fillStyle = '#26292e';
    g.fillRect(4 - arm, 9, 9, 3);
    g.fillStyle = '#fff6d8';
    g.fillRect(12 - arm, 9, 1.6, 3);
  }
  g.restore();
}

export function drawPlayer(g, p, t) {
  drawPerson(g, p, {
    body: '#7d6a35', bodyLight: '#a08a4a', hood: '#5f5028', head: '#b88a6a', legs: '#262a33',
    phone: p.hasPhone && p.mode !== 'run', hiddenAlpha: p.hidden,
  });
  if (p.hidden) {
    g.save();
    g.translate(p.x, p.y);
    g.strokeStyle = 'rgba(140,200,160,0.55)';
    g.setLineDash([3, 4]);
    g.lineWidth = 1.5;
    g.beginPath(); g.arc(0, 0, 17 + Math.sin(t * 4) * 1.5, 0, Math.PI * 2); g.stroke();
    g.restore();
  }
}

export function drawAmbassador(g, a) {
  drawPerson(g, a, {
    body: '#22314b', bodyLight: '#33476a', vest: '#bfe03f', cap: '#141b28', hair: '#2a221d', legs: '#1a1f29',
    flashlight: true, scale: 1.08,
  });
}

export function drawPigeon(g, p, t) {
  const h = p.height || 26;
  g.save();
  // Ground shadow, offset by height.
  shadow(g, p.x + h * 0.35, p.y + h * 0.6, 9, 6, 0.32);
  g.translate(p.x, p.y);
  g.rotate(p.angle);
  // Rotor discs: the giveaway.
  g.fillStyle = 'rgba(200,210,220,0.10)';
  g.strokeStyle = 'rgba(200,210,220,0.22)';
  for (const [rx, ry] of [[7, -9], [7, 9], [-7, -9], [-7, 9]]) {
    g.beginPath(); g.arc(rx, ry, 5.5, 0, Math.PI * 2); g.fill(); g.stroke();
  }
  // Wings.
  const flap = Math.sin(t * 22 + p.seed) * 0.5;
  g.fillStyle = '#6f747c';
  g.save(); g.rotate(-0.35 - flap); g.beginPath(); g.ellipse(-2, -9, 11, 4.2, 0.2, 0, Math.PI * 2); g.fill(); g.restore();
  g.save(); g.rotate(0.35 + flap); g.beginPath(); g.ellipse(-2, 9, 11, 4.2, -0.2, 0, Math.PI * 2); g.fill(); g.restore();
  g.fillStyle = '#3d4148';
  g.fillRect(-14, -1.5, 5, 3);
  // Body and iridescent neck.
  g.fillStyle = '#8e939b';
  g.beginPath(); g.ellipse(-1, 0, 8.5, 5.2, 0, 0, Math.PI * 2); g.fill();
  const neck = g.createLinearGradient(3, -4, 7, 4);
  neck.addColorStop(0, '#4f8f6a');
  neck.addColorStop(1, '#7a4f8e');
  g.fillStyle = neck;
  g.beginPath(); g.ellipse(5, 0, 3.8, 4, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#9da2aa';
  g.beginPath(); g.arc(8.5, 0, 3, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#d6c7a0';
  g.beginPath(); g.moveTo(11, -0.8); g.lineTo(13.4, 0); g.lineTo(11, 0.8); g.fill();
  // Red camera eye.
  const blink = (Math.sin(t * 6 + p.seed) > 0.6) ? 1 : 0.6;
  g.fillStyle = `rgba(255,50,40,${blink})`;
  g.beginPath(); g.arc(9.5, -1.6, 1.1, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(9.5, 1.6, 1.1, 0, Math.PI * 2); g.fill();
  g.restore();
}

export function drawHerdPole(g, n, t) {
  g.save();
  g.translate(n.x, n.y);
  shadow(g, 6, 7, 9, 6, 0.4);
  // Pole cap.
  g.fillStyle = '#3a3d42';
  g.beginPath(); g.arc(0, 0, 5, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#5b5f66';
  g.beginPath(); g.arc(-1, -1, 2.5, 0, Math.PI * 2); g.fill();
  // Solar panel, tilted off the pole.
  g.save();
  g.rotate(n.angle + Math.PI * 0.75);
  g.fillStyle = '#16243f';
  g.fillRect(4, -7, 16, 14);
  g.strokeStyle = '#4a6aa0';
  g.lineWidth = 0.8;
  for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(4 + i * 4, -7); g.lineTo(4 + i * 4, 7); g.stroke(); }
  g.beginPath(); g.moveTo(4, 0); g.lineTo(20, 0); g.stroke();
  g.restore();
  // Camera head on its arm.
  g.rotate(n.angle);
  g.strokeStyle = '#2b2d31'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(0, 0); g.lineTo(8, 0); g.stroke();
  g.fillStyle = '#d8dadd';
  roundRect(g, 6, -4.5, 13, 9, 2.5); g.fill();
  g.fillStyle = '#111';
  g.beginPath(); g.arc(18.5, 0, 3, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#334a6a';
  g.beginPath(); g.arc(18.5, 0, 1.6, 0, Math.PI * 2); g.fill();
  const on = n.meter > 0.05 ? 1 : (Math.sin(t * 3 + n.seed) > 0.85 ? 1 : 0.25);
  g.fillStyle = `rgba(255,40,40,${on})`;
  g.beginPath(); g.arc(9, -3, 1.3, 0, Math.PI * 2); g.fill();
  g.restore();
}

export function drawDoorbell(g, d, t) {
  g.save();
  g.translate(d.x, d.y);
  g.rotate(d.angle);
  g.fillStyle = '#1a1c20';
  roundRect(g, -2, -4, 5, 8, 1.5); g.fill();
  const lit = d.triggered > 0 ? 1 : 0.45 + Math.sin(t * 2 + d.seed) * 0.1;
  g.strokeStyle = `rgba(80,170,255,${lit})`;
  g.lineWidth = 1.4;
  g.beginPath(); g.arc(0.5, 0, 2, 0, Math.PI * 2); g.stroke();
  g.restore();
}

export function drawPhoneOnGround(g, ph, t) {
  g.save();
  g.translate(ph.x, ph.y);
  g.rotate(0.4);
  g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(-3, -5, 9, 13);
  g.fillStyle = '#0e1116'; roundRect(g, -5, -7, 9, 14, 2); g.fill();
  const pulse = ph.pulse > 0 ? 1 : 0.55 + Math.sin(t * 3) * 0.1;
  g.fillStyle = `rgba(150,215,255,${pulse})`;
  g.fillRect(-4, -6, 7, 11);
  g.restore();
}

export function drawMarker(g, x, y, t, color = '#ffd866') {
  const bob = Math.sin(t * 3) * 3;
  g.save();
  g.translate(x, y - 26 + bob);
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.beginPath(); g.ellipse(0, 26 - bob + 6, 8, 3, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(0, 10); g.lineTo(-7, -2); g.arc(0, -4, 7.2, Math.PI * 0.85, Math.PI * 0.15); g.closePath();
  g.fill();
  g.fillStyle = '#1b1b1b';
  g.beginPath(); g.arc(0, -4, 2.8, 0, Math.PI * 2); g.fill();
  g.restore();
}
