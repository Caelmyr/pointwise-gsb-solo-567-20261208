import { OBSTACLE } from './continuum.mjs';

// One drawing routine shared by the main bench and the standalone 390px page.
// It renders real entities only: origin, both zero-thickness rods, carried
// cargo dots, target ports, the circular obstacle and, when present, the exact
// local intrusion witness of a refused move.
export function drawFerry(canvas, view) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const { basis, cargo, ports, evidence, beat, status, clock, limit } = view;
  const points = [
    [0, 0], ...basis, ...Object.values(ports), OBSTACLE.center,
    ...(evidence ? [evidence.nearest] : []),
  ];
  const minX = Math.min(...points.map((p) => p[0])) - 1.2;
  const maxX = Math.max(...points.map((p) => p[0])) + 1.2;
  const minY = Math.min(...points.map((p) => p[1])) - 1.2;
  const maxY = Math.max(...points.map((p) => p[1])) + 1.2;
  const pad = 14;
  const scale = Math.min((W - pad * 2) / (maxX - minX), (H - pad * 2) / (maxY - minY));
  const xOf = (x) => pad + (x - minX) * scale;
  const yOf = (y) => H - pad - (y - minY) * scale;
  const xy = (p) => [xOf(p[0]), yOf(p[1])];

  ctx.fillStyle = '#e8e7d3';
  ctx.fillRect(0, 0, W, H);

  // Grid at integer coordinates.
  ctx.strokeStyle = 'rgba(120,130,110,.35)';
  ctx.lineWidth = 1;
  for (let gx = Math.ceil(minX); gx <= Math.floor(maxX); gx += 1) {
    ctx.beginPath(); ctx.moveTo(xOf(gx), pad); ctx.lineTo(xOf(gx), H - pad); ctx.stroke();
  }
  for (let gy = Math.ceil(minY); gy <= Math.floor(maxY); gy += 1) {
    ctx.beginPath(); ctx.moveTo(pad, yOf(gy)); ctx.lineTo(W - pad, yOf(gy)); ctx.stroke();
  }

  // Axes.
  ctx.strokeStyle = '#7f8a70';
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(pad, yOf(0)); ctx.lineTo(W - pad, yOf(0)); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(xOf(0), pad); ctx.lineTo(xOf(0), H - pad); ctx.stroke();

  // Target ports (rings with tag).
  ctx.font = `bold ${Math.max(10, Math.min(14, scale * 0.8))}px Georgia`;
  for (const [tag, port] of Object.entries(ports)) {
    const [x, y] = xy(port);
    const delivered = cargo[tag].delivered !== null;
    ctx.strokeStyle = delivered ? '#5d7c55' : '#8a6d2f';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = delivered ? '#5d7c55' : '#6b5420';
    ctx.fillText(`${tag}口`, x + 8, y - 7);
    if (delivered) {
      ctx.beginPath(); ctx.moveTo(x - 4, y); ctx.lineTo(x - 1, y + 4); ctx.lineTo(x + 5, y - 5); ctx.stroke();
    }
  }

  // Circular obstacle, exact radius.
  const [cx, cy] = xy(OBSTACLE.center);
  ctx.fillStyle = 'rgba(150,40,30,.22)';
  ctx.strokeStyle = '#a02c20';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, OBSTACLE.radius * scale, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#a02c20';
  ctx.fillText('障', cx + 5, cy - OBSTACLE.radius * scale - 3);

  // The two solid rods from the common origin.
  const origin = xy([0, 0]);
  const armColor = ['#304a6b', '#a83928'];
  basis.forEach((tip, i) => {
    const [x, y] = xy(tip);
    ctx.strokeStyle = armColor[i];
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(...origin); ctx.lineTo(x, y); ctx.stroke();
    ctx.fillStyle = armColor[i];
    ctx.fillRect(x - 3.5, y - 3.5, 7, 7);
    ctx.fillText(['U', 'V'][i], x + 7, y - 5);
  });
  ctx.fillStyle = '#263a31';
  ctx.beginPath(); ctx.arc(origin[0], origin[1], 3, 0, Math.PI * 2); ctx.fill();
  ctx.fillText('O', origin[0] - 12, origin[1] + 4);

  // Cargo still riding an arm: a dot exactly at that arm's tip.
  for (const [tag, item] of Object.entries(cargo)) {
    if (item.delivered === null) {
      const tip = item.arm === 'U' ? basis[0] : basis[1];
      const [x, y] = xy(tip);
      ctx.fillStyle = tag === 'A' ? '#1f5c43' : '#7a3a12';
      ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f9f8ee';
      ctx.font = 'bold 9px system-ui';
      ctx.fillText(tag, x - 3, y + 3);
    }
  }

  // Refused-move witness: ghost swept triangle, tip path and the exact contact.
  if (evidence) {
    const s0 = xy(evidence.start[evidence.move[0] === 'U' ? 0 : 1]);
    const s1 = xy(evidence.end[evidence.move[0] === 'U' ? 0 : 1]);
    ctx.fillStyle = 'rgba(176,44,32,.16)';
    ctx.beginPath(); ctx.moveTo(...origin); ctx.lineTo(...s0); ctx.lineTo(...s1); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(176,44,32,.75)';
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(...s0); ctx.lineTo(...s1); ctx.stroke();
    ctx.setLineDash([]);
    const [wx, wy] = xy(evidence.nearest);
    ctx.strokeStyle = '#a02c20';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(wx, wy, 7, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(wx - 9, wy); ctx.lineTo(wx + 9, wy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(wx, wy - 9); ctx.lineTo(wx, wy + 9); ctx.stroke();
  }

  // Status strip.
  ctx.fillStyle = '#263a31';
  ctx.font = 'bold 11px system-ui';
  const banner = `beat ${beat ?? clock ?? 0} · moves ${clock ?? 0}/${limit ?? '-'} · ${status ?? ''}`;
  ctx.fillText(banner, 8, 14);
}
