/* Traces the 13 floor slabs of the tower on the Architecture chapter's end frame, for SLABS in src/data.js.
   Usage (from the site folder, ffmpeg on PATH): node tools/trace_floors.cjs [seconds = 42.2]  → prints the SLABS strings.
   How: every slab is a white band ~8 px thick. They are followed column by column out from x=1000, all at once and kept
   in order, so two lines never share a slab. The curved left face reflects too much to follow, so there each slab is the
   whitest straight segment from the left edge to a corner on its terrace; across the right tower each is a straight fit.
   START (slab y's at x=1000, top down) and the x limits below belong to the 42.2 s frame: re-measure them for another one. */
const { execFileSync } = require('child_process'), path = require('path');
const T = process.argv[2] || '42.2', W = 1920, H = 1080;
const px = execFileSync('ffmpeg', ['-v', 'error', '-ss', T, '-i', path.join(__dirname, '..', 'public', 'elementum.mp4'), '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: W * H * 3 + 1e6 });
const white = (x, y) => { const i = (y * W + x) * 3, lo = Math.min(px[i], px[i + 1], px[i + 2]), hi = Math.max(px[i], px[i + 1], px[i + 2]); return lo > 170 && hi - lo < 45; };
function runs(x) {   // white runs in a column, as [top, bottom]
  const out = [];
  for (let y = 100; y < 720; y++) if (white(x, y) && !white(x, y - 1)) { let e = y; while (e < 720 && white(x, e)) e++; if (e - y >= 3) out.push([y, e - 1]); }
  return out;
}
const X0 = 1000, START = [205, 234, 267, 299, 334, 370, 408, 447, 488, 532, 578, 625, 675], GAP = 14, STEP = 2;
const XL = 700, XR = 1388, CORNER = 1320;   // building's left edge, right edge, right tower's front corner

function march(dir, xEnd) {
  const ys = [...START], prev = START.map(y => [y - 3, y + 3]), slope = START.map(() => 0), cols = [];
  for (let x = X0 + dir * STEP; dir > 0 ? x <= xEnd : x >= xEnd; x += dir * STEP) {
    const c = runs(x); let floor = -Infinity;
    ys.forEach((y, k) => {
      const pred = y + slope[k] * dir * STEP, [s, e] = prev[k];
      const best = c.filter(([a, b]) => (a + b) / 2 > floor + GAP && a <= e + 1 && b >= s - 1 && b - a < 22 && Math.abs((a + b) / 2 - pred) <= 6)
        .sort((p, q) => Math.abs((p[0] + p[1]) / 2 - pred) - Math.abs((q[0] + q[1]) / 2 - pred))[0];
      let ny;
      if (best) { ny = (best[0] + best[1]) / 2; slope[k] = .8 * slope[k] + .2 * (ny - y) / (dir * STEP); prev[k] = best; }
      else { ny = pred; slope[k] *= .9; prev[k] = [ny - 4, ny + 4]; }
      if (dir > 0) slope[k] = Math.max(-.15, Math.min(.15, slope[k]));   // rightward slabs are near flat
      ys[k] = ny = Math.max(ny, floor + GAP); floor = ny;
    });
    cols.push([x, [...ys]]);
  }
  return cols;
}
const smooth = raw => {   // median of 5, then mean of 7
  const med = raw.map((_, i) => { const s = raw.slice(Math.max(0, i - 2), i + 3).map(p => p[1]).sort((a, b) => a - b); return s[s.length >> 1]; });
  return raw.map((p, i) => { const s = med.slice(Math.max(0, i - 3), i + 4); return [p[0], s.reduce((a, b) => a + b) / s.length]; });
};
const whiteNear = (x, y) => white(x, y) || white(x, y - 1) || white(x, y + 1);
function face(line, below) {   // fitted bottom up: slabs sit 28–48 px apart at the edge, and corners move left going up
  let best = null;
  for (const [xc, yc] of line.filter(([x]) => x >= 770 && x <= (below ? below.xc : 930) && x % 4 === 0))
    for (let yl = below ? below.yl - 48 : Math.round(yc) - 40; yl <= (below ? below.yl - 28 : yc + 10); yl++) {
      let hit = 0, n = 0;
      for (let x = XL; x <= xc; x++) { n++; hit += whiteNear(x, Math.round(yl + (yc - yl) * (x - XL) / (xc - XL))); }
      const score = hit / n + (xc - 760) / 4000;   // whiter wins; among equals, the longer face
      if (!best || score > best.score) best = { score, xc, yl };
    }
  return best;
}
function fit(pts) {   // Theil–Sen line, so trees and glints don't pull it
  const s = []; for (let i = 0; i < pts.length; i += 3) for (let j = i + 3; j < pts.length; j += 3) s.push((pts[j][1] - pts[i][1]) / (pts[j][0] - pts[i][0]));
  const med = a => a.sort((p, q) => p - q)[a.length >> 1], m = med(s), b = med(pts.map(([x, y]) => y - m * x));
  return x => m * x + b;
}
function tower(line) {
  const front = fit(line.filter(([x]) => x >= 1160 && x <= 1312)), side = fit(line.filter(([x]) => x >= 1330));
  let xj = 1160; while (xj > 980 && Math.abs((line.find(([x]) => x === xj) || [0, front(xj)])[1] - front(xj)) < 4) xj -= 2;   // where the terrace meets it
  const yc = front(CORNER);
  return { xj, pts: [[xj, front(xj)], [CORNER, yc], [XR, yc + side(XR) - side(CORNER)]] };
}
function simplify(p, eps) {   // Douglas–Peucker
  if (p.length < 3) return p;
  const [a, b] = [p[0], p[p.length - 1]]; let k = 0, dmax = 0;
  for (let i = 1; i < p.length - 1; i++) { const d = Math.abs((b[1] - a[1]) * p[i][0] - (b[0] - a[0]) * p[i][1] + b[0] * a[1] - b[1] * a[0]) / Math.hypot(b[1] - a[1], b[0] - a[0]); if (d > dmax) { dmax = d; k = i; } }
  return dmax > eps ? [...simplify(p.slice(0, k + 1), eps).slice(0, -1), ...simplify(p.slice(k), eps)] : [a, b];
}

const cols = [...march(-1, XL - 3).reverse(), [X0, START], ...march(1, XR)];
const traced = START.map((_, k) => smooth(cols.map(([x, ys]) => [x, ys[k]])));
let below = null;
const lines = [...traced].reverse().map(line => {
  const f = below = face(line, below), t = tower(line);
  return [...simplify([[XL, f.yl], ...line.filter(([x]) => x >= f.xc && x < t.xj)], 2), ...t.pts].map(([x, y]) => [x, Math.round(y)]);
}).reverse();
console.log(lines.map(l => `  '${l.map(p => p.join(',')).join(' ')}',`).join('\n'));
