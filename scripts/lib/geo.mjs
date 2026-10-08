// Geometry helpers for the base maps: Mercator projection, clipping to the map frame, joining
// OpenStreetMap ways into lines and rings, simplification and SVG path output.
//
// Working coordinates are projected Mercator degrees with y pointing north. The frame is
// { x0, y0, x1, y1 } in those units. Output coordinates are map units (0..w, 0..h, y down).

const RAD = Math.PI / 180;

export const mercY = lat => Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / RAD;
export const project = ([lon, lat]) => [lon, mercY(lat)];

// bbox [west, south, east, north] in degrees -> frame and output scale for a given width.
export function frameFor(bbox, width) {
  const [w, s, e, n] = bbox;
  const f = { x0: w, y0: mercY(s), x1: e, y1: mercY(n) };
  const k = width / (f.x1 - f.x0);
  return { ...f, k, w: width, h: Math.round((f.y1 - f.y0) * k) };
}

export const toMap = (f, [x, y]) => [(x - f.x0) * f.k, (f.y1 - y) * f.k];
export const lonLatToMap = (f, ll) => toMap(f, project(ll));

const inside = (f, [x, y]) => x >= f.x0 && x <= f.x1 && y >= f.y0 && y <= f.y1;

// ---------------------------------------------------------------------------------------------
// Clipping

// Sutherland-Hodgman: clip a closed polygon ring to the frame. Fine for filled shapes; edges
// that run along the frame are harmless.
export function clipRing(f, ring) {
  const edges = [
    [p => p[0] >= f.x0, (a, b) => cutX(a, b, f.x0)],
    [p => p[0] <= f.x1, (a, b) => cutX(a, b, f.x1)],
    [p => p[1] >= f.y0, (a, b) => cutY(a, b, f.y0)],
    [p => p[1] <= f.y1, (a, b) => cutY(a, b, f.y1)],
  ];
  let out = ring;
  for (const [keep, cut] of edges) {
    if (!out.length) break;
    const input = out;
    out = [];
    for (let i = 0; i < input.length; i++) {
      const a = input[(i + input.length - 1) % input.length];
      const b = input[i];
      if (keep(b)) {
        if (!keep(a)) out.push(cut(a, b));
        out.push(b);
      } else if (keep(a)) out.push(cut(a, b));
    }
  }
  return out;
}

const cutX = (a, b, x) => [x, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])];
const cutY = (a, b, y) => [a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]), y];

// Liang-Barsky segment clip. Returns [t0, t1] along a->b inside the frame, or null.
function clipSegment(f, a, b) {
  let t0 = 0, t1 = 1;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const tests = [
    [-dx, a[0] - f.x0], [dx, f.x1 - a[0]],
    [-dy, a[1] - f.y0], [dy, f.y1 - a[1]],
  ];
  for (const [p, q] of tests) {
    if (p === 0) {
      if (q < 0) return null;
    } else {
      const t = q / p;
      if (p < 0) {
        if (t > t1) return null;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return null;
        if (t < t1) t1 = t;
      }
    }
  }
  return [t0, t1];
}

const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

// Clip an open line to the frame. Returns the pieces that lie inside.
export function clipLine(f, line) {
  const pieces = [];
  let cur = null;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i];
    const hit = clipSegment(f, a, b);
    if (!hit) {
      if (cur) pieces.push(cur), (cur = null);
      continue;
    }
    const [t0, t1] = hit;
    const p0 = t0 > 0 ? lerp(a, b, t0) : a;
    const p1 = t1 < 1 ? lerp(a, b, t1) : b;
    if (!cur || t0 > 0) {
      if (cur) pieces.push(cur);
      cur = [p0];
    }
    cur.push(p1);
    if (t1 < 1) pieces.push(cur), (cur = null);
  }
  if (cur) pieces.push(cur);
  return pieces.filter(p => p.length > 1);
}

// ---------------------------------------------------------------------------------------------
// Coastlines. OSM coastline ways have the land on their left. Closed rings are islands; open
// chains cross the frame and are closed by walking anticlockwise round the frame edge.

function perimeterT(f, [x, y]) {
  const W = f.x1 - f.x0, H = f.y1 - f.y0;
  const e = 1e-9 * Math.max(W, H);
  if (Math.abs(y - f.y0) < e) return x - f.x0; // bottom, west to east
  if (Math.abs(x - f.x1) < e) return W + (y - f.y0); // right, south to north
  if (Math.abs(y - f.y1) < e) return W + H + (f.x1 - x); // top, east to west
  return 2 * W + H + (f.y1 - y); // left, north to south
}

function corners(f) {
  const W = f.x1 - f.x0, H = f.y1 - f.y0;
  return [
    [W, [f.x1, f.y0]],
    [W + H, [f.x1, f.y1]],
    [2 * W + H, [f.x0, f.y1]],
    [2 * W + 2 * H, [f.x0, f.y0]],
  ];
}

export function coastToLand(f, chains) {
  const rings = [];
  const pieces = [];
  for (const c of chains) {
    const closed = c.length > 3 && c[0][0] === c[c.length - 1][0] && c[0][1] === c[c.length - 1][1];
    let line = c;
    if (closed) {
      const out = c.findIndex(p => !inside(f, p));
      if (out < 0) {
        rings.push(c);
        continue;
      }
      // Start the ring outside the frame so that every clipped piece enters and leaves it.
      line = [...c.slice(out, -1), ...c.slice(0, out + 1)];
    }
    for (const piece of clipLine(f, line)) {
      const a = piece[0], b = piece[piece.length - 1];
      if (!onEdge(f, a) || !onEdge(f, b)) continue; // a dangling end inside the frame
      pieces.push({ pts: piece, tIn: perimeterT(f, piece[0]), tOut: perimeterT(f, piece[piece.length - 1]) });
    }
  }
  const P = 2 * (f.x1 - f.x0) + 2 * (f.y1 - f.y0);
  const used = new Set();
  for (const start of pieces) {
    if (used.has(start)) continue;
    const ring = [];
    let p = start;
    for (let guard = 0; guard <= pieces.length; guard++) {
      used.add(p);
      ring.push(...p.pts);
      // Next entry anticlockwise from this exit.
      let best = null, bestD = Infinity;
      for (const q of pieces) {
        if (used.has(q) && q !== start) continue;
        const d = (q.tIn - p.tOut + P) % P;
        if (d < bestD) (best = q), (bestD = d);
      }
      if (!best) break;
      const from = p.tOut, span = bestD;
      const around = corners(f).flatMap(([t, pt]) => [[t, pt], [t + P, pt]]).sort((a, b) => a[0] - b[0]);
      for (const [t, pt] of around) {
        const d = t - from;
        if (d > 0 && d < span) ring.push(pt);
      }
      if (best === start) break;
      p = best;
    }
    rings.push(ring);
  }
  return rings;
}

function onEdge(f, [x, y]) {
  const e = 1e-9 * Math.max(f.x1 - f.x0, f.y1 - f.y0);
  return Math.abs(x - f.x0) < e || Math.abs(x - f.x1) < e || Math.abs(y - f.y0) < e || Math.abs(y - f.y1) < e;
}

// ---------------------------------------------------------------------------------------------
// Joining OSM ways that share end nodes. Each way: { nodes: [id...], pts: [[x, y]...] }.

export function joinWays(ways, { reverse = false } = {}) {
  const left = new Set(ways.map((_, i) => i));
  const byStart = new Map(), byEnd = new Map();
  ways.forEach((w, i) => {
    const s = w.nodes[0], e = w.nodes[w.nodes.length - 1];
    (byStart.get(s) ?? byStart.set(s, []).get(s)).push(i);
    (byEnd.get(e) ?? byEnd.set(e, []).get(e)).push(i);
  });
  const take = (list, flip) => {
    for (const i of list ?? []) if (left.has(i)) return { i, flip };
    return null;
  };
  const chains = [];
  while (left.size) {
    const first = left.values().next().value;
    left.delete(first);
    let nodes = [...ways[first].nodes], pts = [...ways[first].pts];
    // Extend forwards.
    for (;;) {
      const end = nodes[nodes.length - 1];
      if (end === nodes[0] && nodes.length > 2) break;
      const hit = take(byStart.get(end), false) ?? (reverse ? take(byEnd.get(end), true) : null);
      if (!hit) break;
      left.delete(hit.i);
      const w = ways[hit.i];
      const n = hit.flip ? [...w.nodes].reverse() : w.nodes;
      const p = hit.flip ? [...w.pts].reverse() : w.pts;
      nodes = nodes.concat(n.slice(1));
      pts = pts.concat(p.slice(1));
    }
    // Extend backwards.
    for (;;) {
      const start = nodes[0];
      if (start === nodes[nodes.length - 1] && nodes.length > 2) break;
      const hit = take(byEnd.get(start), false) ?? (reverse ? take(byStart.get(start), true) : null);
      if (!hit) break;
      left.delete(hit.i);
      const w = ways[hit.i];
      const n = hit.flip ? [...w.nodes].reverse() : w.nodes;
      const p = hit.flip ? [...w.pts].reverse() : w.pts;
      nodes = n.slice(0, -1).concat(nodes);
      pts = p.slice(0, -1).concat(pts);
    }
    chains.push(pts);
  }
  return chains;
}

// ---------------------------------------------------------------------------------------------
// Simplification (Douglas-Peucker, in output units) and SVG paths.

export function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let max = 0, idx = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i];
      const d = len ? Math.abs(dy * px - dx * py + bx * ay - by * ax) / len : Math.hypot(px - ax, py - ay);
      if (d > max) (max = d), (idx = i);
    }
    if (max > tol && idx > 0) {
      keep[idx] = 1;
      stack.push([a, idx], [idx, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

export const ringArea = pts => {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length];
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s) / 2;
};

const num = v => {
  const r = Math.round(v * 10) / 10;
  return Object.is(r, -0) ? '0' : String(r);
};

// Relative path commands keep the output small.
export function pathD(pts, closed) {
  if (!pts.length) return '';
  let d = `M${num(pts[0][0])} ${num(pts[0][1])}`;
  let [px, py] = [Math.round(pts[0][0] * 10) / 10, Math.round(pts[0][1] * 10) / 10];
  let body = '';
  for (let i = 1; i < pts.length; i++) {
    const x = Math.round(pts[i][0] * 10) / 10, y = Math.round(pts[i][1] * 10) / 10;
    const dx = x - px, dy = y - py;
    if (!dx && !dy) continue;
    body += ` ${num(dx)} ${num(dy)}`;
    (px = x), (py = y);
  }
  return d + (body ? ` l${body}` : '') + (closed ? 'z' : '');
}
