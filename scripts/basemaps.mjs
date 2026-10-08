// Builds the base maps for the extras (data/basemaps/<id>.json) from public map data.
//
//   node scripts/basemaps.mjs fetch <dir>   download the raw data into <dir> (not committed)
//   node scripts/basemaps.mjs build <dir>   write data/basemaps/*.json from <dir>
//   node scripts/basemaps.mjs preview <dir> also write <dir>/preview/<id>.svg for checking by eye
//
// Sources: Natural Earth 1:10m (public domain) for the wide maps, OpenStreetMap (ODbL, credited
// on the page) for harbour and city detail. The story is set in 1815-1838, so the city maps
// draw only what was already there: the sea and rivers, old walls and streets that kept their
// line. Modern harbour works are left out. Labels are never part of a base map; every label is
// an extras item gated to its chapter.
//
// Map ids are neutral (m01...) so file names say nothing about where the story goes.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './lib/data.mjs';
import {
  frameFor, project, toMap, clipRing, clipLine, coastToLand, joinWays, simplify, ringArea, pathD,
} from './lib/geo.mjs';

const OUT = path.join(ROOT, 'data', 'basemaps');
const NE = 'https://cdn.jsdelivr.net/gh/nvkelso/natural-earth-vector@master/geojson';
const NE_FILES = ['ne_10m_land', 'ne_10m_minor_islands', 'ne_10m_rivers_lake_centerlines', 'ne_10m_lakes'];
const OVERPASS = 'https://overpass-api.de/api/interpreter';

// Overpass queries, one raw file each. Bounding boxes are (south, west, north, east) and a little
// larger than the maps that use them, so coastlines can be closed against the map frame.
const OSM = {
  'osm-marseille': `[out:json][timeout:180];(
    way["natural"="coastline"](43.15,5.18,43.36,5.48);
    way["man_made"~"breakwater|pier|groyne"](43.26,5.30,43.36,5.40););out geom;`,
  'osm-rome': `[out:json][timeout:180];(
    way["waterway"="river"]["name"~"Tevere|Almone|Aniene"](41.83,12.40,41.95,12.56);
    relation["natural"="water"]["water"="river"]["name"~"Tevere"](41.83,12.40,41.95,12.56);
    way["natural"="water"]["water"="river"](41.83,12.40,41.95,12.56);
    way["historic"="citywalls"](41.83,12.40,41.95,12.56);
    way["barrier"="city_wall"](41.83,12.40,41.95,12.56);
    way["highway"]["name"~"^(Via del Corso|Via del Babuino|Via di Ripetta|Via Sistina|Via Frattina|Via dei Condotti|Via Appia Antica|Via di Porta San Sebastiano|Via di San Gregorio|Via Urbana|Via delle Muratte|Via Giulia|Via della Lungara|Via di San Giovanni in Laterano|Via Merulana|Via del Quirinale|Via delle Quattro Fontane|Via del Tritone|Via di Santa Maria Maggiore|Via Labicana|Via della Conciliazione|Via Ostiense|Via di Porta Maggiore|Via di Monte Testaccio|Via della Marmorata|Via di San Teodoro|Via dei Cerchi|Via delle Terme di Caracalla|Via Cavour)$"](41.83,12.40,41.95,12.56);
    );out geom;`,
  'osm-paris': `[out:json][timeout:180];(
    relation["natural"="water"]["name"="La Seine"](48.80,2.20,48.92,2.45);
    way["natural"="water"]["water"="river"](48.80,2.20,48.92,2.45);
    relation["route"="subway"]["ref"~"^(2|6)$"]["network"~"Métro de Paris"];
    way["highway"]["name"~"^(Boulevard de la Madeleine|Boulevard des Capucines|Boulevard des Italiens|Boulevard Montmartre|Boulevard Poissonnière|Boulevard de Bonne-Nouvelle|Boulevard Saint-Denis|Boulevard Saint-Martin|Boulevard du Temple|Boulevard des Filles-du-Calvaire|Boulevard Beaumarchais|Rue de Rivoli|Avenue des Champs-Élysées|Rue Saint-Honoré|Rue du Faubourg Saint-Honoré|Rue Saint-Denis|Rue Saint-Martin|Rue Saint-Jacques|Rue de Vaugirard|Rue de Grenelle|Rue de la Chaussée-d'Antin|Rue du Helder|Rue Montmartre|Rue de Richelieu|Rue de Tournon|Rue Coq-Héron|Rue Meslay|Rue de Bercy|Rue du Faubourg Saint-Antoine|Rue de Sèvres|Rue du Bac|Rue de l'Université|Rue Saint-Dominique|Boulevard des Invalides|Boulevard du Montparnasse)$"](48.80,2.20,48.92,2.45);
    );out geom;`,
};

// Layer helpers for OSM data.
const named = re => e => e.type === 'way' && re.test(e.tags?.name ?? '');
const waysToLines = (els, keep) =>
  joinWays(els.filter(keep).map(w => ({ nodes: w.nodes, pts: wayPts(w) })), { reverse: true });
const clipAll = (f, lines) => lines.flatMap(l => clipLine(f, l));

// Rings from multipolygon relations (outer and inner members alike; drawn even-odd).
function relationRings(f, els, keep) {
  const rings = [];
  for (const rel of els.filter(e => e.type === 'relation' && keep(e))) {
    const ways = rel.members
      .filter(m => m.type === 'way' && m.geometry)
      .map(m => ({
        nodes: m.geometry.map(p => `${p.lat},${p.lon}`), // members carry no node ids; join on coordinates
        pts: m.geometry.map(p => project([p.lon, p.lat])),
      }));
    for (const r of joinWays(ways, { reverse: true })) {
      const clipped = clipRing(f, r);
      if (clipped.length >= 3) rings.push(clipped);
    }
  }
  return rings;
}

// The ways of one direction of a metro line, joined into a single line.
function routeLines(els, ref) {
  const rel = els.find(e => e.type === 'relation' && e.tags?.route === 'subway' && e.tags?.ref === ref);
  const ways = rel.members
    .filter(m => m.type === 'way' && m.geometry && (m.role === '' || m.role === 'route'))
    .map(m => ({ nodes: m.geometry.map(p => `${p.lat},${p.lon}`), pts: m.geometry.map(p => project([p.lon, p.lat])) }));
  return joinWays(ways, { reverse: true });
}

// Marseilles before the docks. Breakwaters and moles are later; so are the docks north of the
// Old Port (from the 1840s), whose shore is replaced by an approximate line along the foot of the
// old town to the cove of La Joliette.
const OLD_SHORE = {
  drop: t => /breakwater|pier|groyne/.test(t.man_made ?? '') || /^Digue /.test(t.name ?? ''),
  bridge: 300,
  cut: [[5.30, 43.2966], [5.3633, 43.2966], [5.3633, 43.2982], [5.376, 43.2982], [5.376, 43.33], [5.30, 43.33]],
  shore: [[5.3712, 43.3135], [5.3688, 43.3085], [5.3668, 43.3045], [5.3652, 43.3012], [5.3638, 43.2992], [5.3626, 43.2976], [5.3621, 43.2968]],
};

// Base maps. bbox is [west, south, east, north].
const MAPS = [
  // The western Mediterranean.
  {
    id: 'm01',
    bbox: [-1.4, 35.3, 16.9, 45.6],
    layers: [
      { kind: 'land', from: 'ne' },
      { kind: 'lake', from: 'ne' },
      { kind: 'river', from: 'ne', maxRank: 5, tol: 0.6, minLength: 25 },
    ],
    tol: 0.5,
    minArea: 0.3,
  },
  // The Tuscan islands and the coast from Leghorn to Civita Vecchia.
  {
    id: 'm02',
    bbox: [9.2, 41.25, 12.05, 43.75],
    layers: [{ kind: 'land', from: 'ne' }, { kind: 'lake', from: 'ne' }, { kind: 'river', from: 'ne', maxRank: 7, minLength: 20 }],
    tol: 0.4,
    minArea: 0.2,
  },
  // Marseilles, its bay and islands.
  {
    id: 'm03',
    bbox: [5.215, 43.165, 5.455, 43.309],
    credit: 'osm',
    layers: [{ kind: 'land', from: 'osm-marseille', coast: OLD_SHORE }],
    tol: 0.35,
    minArea: 0.4,
  },
  // The Old Port of Marseilles.
  {
    id: 'm04',
    bbox: [5.349, 43.2835, 5.392, 43.3035],
    credit: 'osm',
    layers: [{ kind: 'land', from: 'osm-marseille', coast: OLD_SHORE }],
    tol: 0.5,
    minArea: 2,
  },
  // France between Paris and the Mediterranean.
  {
    id: 'm05',
    bbox: [-2.2, 42.25, 8.4, 49.45],
    layers: [{ kind: 'land', from: 'ne' }, { kind: 'lake', from: 'ne' }, { kind: 'river', from: 'ne', maxRank: 6, minLength: 30 }],
    tol: 0.5,
    minArea: 0.5,
  },
  // Paris inside its old customs wall.
  {
    id: 'm06',
    bbox: [2.245, 48.823, 2.418, 48.9],
    credit: 'osm',
    layers: [
      { kind: 'water', from: 'osm-paris', rings: (f, els) => relationRings(f, els, e => e.tags?.name === 'La Seine') },
      // Rue de Rivoli ran only from the Concorde to the Louvre until the 1850s.
      { kind: 'street', from: 'osm-paris', lines: (f, els) => clipAll(f, waysToLines(els, e => e.type === 'way' && e.tags?.highway && !(e.tags.name === 'Rue de Rivoli' && e.geometry.some(p => p.lon > 2.3365)))), tol: 0.8, minLength: 6 },
      { kind: 'wall', from: 'osm-paris', lines: (f, els) => clipAll(f, [...routeLines(els, '2'), ...routeLines(els, '6')]), tol: 0.8 },
    ],
    tol: 0.5,
    minArea: 1,
  },
  // Rome inside the Aurelian walls, with the Appian Way.
  {
    id: 'm07',
    bbox: [12.441, 41.851, 12.531, 41.919],
    credit: 'osm',
    layers: [
      { kind: 'river', from: 'osm-rome', lines: (f, els) => clipAll(f, waysToLines(els, e => e.type === 'way' && e.tags?.waterway === 'river' && /Tevere/.test(e.tags?.name ?? ''))), tol: 0.6 },
      { kind: 'stream', from: 'osm-rome', lines: (f, els) => clipAll(f, waysToLines(els, e => e.type === 'way' && e.tags?.waterway === 'river' && /Almone|Aniene/.test(e.tags?.name ?? ''))), tol: 0.6 },
      { kind: 'street', from: 'osm-rome', lines: (f, els) => clipAll(f, waysToLines(els, e => e.type === 'way' && e.tags?.highway && !/Conciliazione|Cavour|Labicana|Tritone/.test(e.tags.name))), tol: 0.8, minLength: 6 },
      { kind: 'wall', from: 'osm-rome', lines: (f, els) => clipAll(f, waysToLines(els, e => e.type === 'way' && (e.tags?.historic === 'citywalls' || e.tags?.barrier === 'city_wall'))), tol: 0.8, minLength: 10 },
    ],
    tol: 0.5,
  },
  // The country round Rome.
  {
    id: 'm08',
    bbox: [11.6, 41.15, 13.9, 42.45],
    layers: [{ kind: 'land', from: 'ne' }, { kind: 'lake', from: 'ne' }, { kind: 'river', from: 'ne', maxRank: 9, minLength: 10 }],
    tol: 0.4,
    minArea: 0.3,
  },
];

// ---------------------------------------------------------------------------------------------
// Sources

const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));

function neFeatures(dir, name) {
  return readJson(path.join(dir, `${name}.geojson`)).features;
}

// GeoJSON polygons/lines -> arrays of [lon, lat] rings or lines.
function geomParts(g) {
  if (!g) return [];
  if (g.type === 'Polygon') return g.coordinates;
  if (g.type === 'MultiPolygon') return g.coordinates.flat();
  if (g.type === 'LineString') return [g.coordinates];
  if (g.type === 'MultiLineString') return g.coordinates;
  return [];
}

function osmElements(dir, name) {
  return readJson(path.join(dir, `${name}.json`)).elements;
}

const wayPts = w => w.geometry.map(p => project([p.lon, p.lat]));

// ---------------------------------------------------------------------------------------------
// Building

function finishRings(f, rings, { tol, minArea }) {
  const out = [];
  for (const r of rings) {
    const pts = simplify(r.map(p => toMap(f, p)), tol);
    if (pts.length < 3 || ringArea(pts) < minArea) continue;
    out.push(pathD(pts, true));
  }
  return out.join('');
}

function finishLines(f, lines, { tol, minLength = 0 }) {
  const out = [];
  for (const l of lines) {
    const pts = simplify(l.map(p => toMap(f, p)), tol);
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (pts.length < 2 || len < minLength) continue;
    out.push(pathD(pts, false));
  }
  return out.join('');
}

function neRings(f, dir, files) {
  const rings = [];
  for (const file of files) {
    for (const feat of neFeatures(dir, file)) {
      for (const ring of geomParts(feat.geometry)) {
        const clipped = clipRing(f, ring.map(project));
        if (clipped.length >= 3) rings.push(clipped);
      }
    }
  }
  return rings;
}

function neLines(f, dir, file, filter = () => true) {
  const lines = [];
  for (const feat of neFeatures(dir, file)) {
    if (!filter(feat.properties)) continue;
    for (const line of geomParts(feat.geometry)) lines.push(...clipLine(f, line.map(project)));
  }
  return lines;
}

// OSM coastline -> land rings. `drop(tags)` removes coastline ways (modern breakwaters and
// moles); the gaps they leave in the shore are closed with a straight line if the two loose
// ends are within `bridge` metres of each other.
//
// `cut` is a [lon, lat] polygon whose coastline is replaced by `shore`, a hand-drawn line with
// the land on its left (used where the modern docks stand on reclaimed land).
function osmLand(f, els, { drop = () => false, bridge = 0, cut = null, shore = null } = {}) {
  const ways = els
    .filter(e => e.type === 'way' && e.tags?.natural === 'coastline' && !drop(e.tags))
    .map(w => ({ nodes: w.nodes, pts: wayPts(w) }));
  let chains = joinWays(ways);
  if (cut) {
    const poly = cut.map(project);
    chains = chains.flatMap(c => splitOutside(c, p => pointInPolygon(p, poly)));
    chains.push(shore.map(project));
  }
  if (bridge) chains = bridgeGaps(f, chains, bridge);
  return coastToLand(f, chains);
}

function pointInPolygon([x, y], poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// Remove the points of a chain that fall in a region, splitting it into the runs outside.
function splitOutside(chain, inRegion) {
  const closed = chain.length > 3 && chain[0][0] === chain.at(-1)[0] && chain[0][1] === chain.at(-1)[1];
  if (!chain.some(inRegion)) return [chain];
  let pts = chain;
  if (closed) {
    const k = chain.findIndex(inRegion);
    pts = [...chain.slice(k, -1), ...chain.slice(0, k + 1)]; // start inside, so runs do not wrap
  }
  const runs = [];
  let cur = [];
  for (const p of pts) {
    if (inRegion(p)) {
      if (cur.length > 1) runs.push(cur);
      cur = [];
    } else cur.push(p);
  }
  if (cur.length > 1) runs.push(cur);
  return runs;
}

// Join open chains end-to-start where the gap is short (maxGap in metres).
function bridgeGaps(f, chains, maxGap) {
  const isClosed = c => c.length > 3 && c[0][0] === c.at(-1)[0] && c[0][1] === c.at(-1)[1];
  // A Mercator degree is 111.32 km times cos(latitude) in both directions.
  const midLat = 2 * Math.atan(Math.exp(((f.y0 + f.y1) / 2) * (Math.PI / 180))) - Math.PI / 2;
  const mPerDeg = 111320 * Math.cos(midLat);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) * mPerDeg;
  const done = chains.filter(isClosed);
  const open = chains.filter(c => !isClosed(c));
  for (let merged = true; merged; ) {
    merged = false;
    for (let i = 0; i < open.length && !merged; i++) {
      let best = -1, bestD = maxGap;
      open.forEach((o, j) => {
        const d = dist(open[i].at(-1), o[0]);
        if (d <= bestD) (best = j), (bestD = d);
      });
      if (best < 0) continue;
      if (best === i) {
        done.push([...open[i], open[i][0]]); // closes on itself
        open.splice(i, 1);
      } else {
        open[i] = open[i].concat(open[best]);
        open.splice(best, 1);
      }
      merged = true;
    }
  }
  return done.concat(open);
}

function buildMap(spec, dir) {
  const f = frameFor(spec.bbox, spec.width ?? 1000);
  const layers = [];
  for (const L of spec.layers) {
    const tol = L.tol ?? spec.tol ?? 0.5;
    const minArea = L.minArea ?? spec.minArea ?? 0.5;
    let d = '';
    if (L.from === 'ne' && L.kind === 'land') d = finishRings(f, neRings(f, dir, ['ne_10m_land', 'ne_10m_minor_islands']), { tol, minArea });
    else if (L.from === 'ne' && L.kind === 'lake') d = finishRings(f, neRings(f, dir, ['ne_10m_lakes']), { tol, minArea: minArea * 2 });
    else if (L.from === 'ne' && L.kind === 'river') {
      d = finishLines(f, neLines(f, dir, 'ne_10m_rivers_lake_centerlines', p => (p.scalerank ?? 9) <= (L.maxRank ?? 9) && p.featurecla !== 'Lake Centerline'), { tol, minLength: L.minLength ?? 8 });
    } else if (L.kind === 'land') d = finishRings(f, osmLand(f, osmElements(dir, L.from), L.coast), { tol, minArea });
    else if (L.lines) d = finishLines(f, L.lines(f, osmElements(dir, L.from)), { tol, minLength: L.minLength ?? 0 });
    else if (L.rings) d = finishRings(f, L.rings(f, osmElements(dir, L.from)), { tol, minArea });
    if (d) layers.push({ kind: L.kind, d });
  }
  return { id: spec.id, bbox: spec.bbox, w: f.w, h: f.h, credit: spec.credit ?? 'ne', layers };
}

// ---------------------------------------------------------------------------------------------
// Preview SVG, for checking a map by eye.

const PREVIEW_STYLE = {
  land: 'fill:#efe6cf;stroke:#8a7a55;stroke-width:.6',
  lake: 'fill:#cfe0e6;stroke:#7a9aa6;stroke-width:.4',
  water: 'fill:#cfe0e6;stroke:#7a9aa6;stroke-width:.4',
  river: 'fill:none;stroke:#6f97a8;stroke-width:1.2',
  wall: 'fill:none;stroke:#7b4a3a;stroke-width:2;stroke-dasharray:4 2',
  street: 'fill:none;stroke:#b9a98a;stroke-width:1.4',
  mole: 'fill:none;stroke:#8a7a55;stroke-width:1.5',
};

function previewSvg(m, pins = []) {
  const body = m.layers.map(l => `<path d="${l.d}" style="${PREVIEW_STYLE[l.kind] ?? 'fill:none;stroke:red'}"/>`).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${m.w} ${m.h}" width="${m.w}" height="${m.h}" style="background:#cfe0e6">\n${body}\n${pins.join('\n')}</svg>\n`;
}

// ---------------------------------------------------------------------------------------------

async function fetchAll(dir) {
  fs.mkdirSync(dir, { recursive: true });
  for (const name of NE_FILES) {
    const file = path.join(dir, `${name}.geojson`);
    if (fs.existsSync(file)) continue;
    const res = await fetch(`${NE}/${name}.geojson`);
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    console.log(`fetched ${name}`);
  }
  for (const [name, query] of Object.entries(OSM)) {
    const file = path.join(dir, `${name}.json`);
    if (fs.existsSync(file)) continue;
    let res;
    for (let attempt = 1; ; attempt++) {
      res = await fetch(OVERPASS, {
        method: 'POST',
        headers: { 'User-Agent': 'monte-cristo-companion/1.0 (personal, non-commercial)' },
        body: new URLSearchParams({ data: query }),
      });
      if (res.ok || attempt === 4 || ![429, 502, 503, 504].includes(res.status)) break;
      console.log(`${name}: HTTP ${res.status}, retrying`);
      await new Promise(r => setTimeout(r, 30000 * attempt)); // the public server is busy
    }
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    fs.writeFileSync(file, await res.text());
    console.log(`fetched ${name}`);
    await new Promise(r => setTimeout(r, 5000)); // be polite to the public server
  }
}

const [cmd, dir] = process.argv.slice(2);
if (!['fetch', 'build', 'preview'].includes(cmd) || !dir) {
  console.error('usage: node scripts/basemaps.mjs fetch|build|preview <raw-data-dir>');
  process.exit(2);
}
if (cmd === 'fetch') await fetchAll(dir);
else {
  fs.mkdirSync(OUT, { recursive: true });
  if (cmd === 'preview') fs.mkdirSync(path.join(dir, 'preview'), { recursive: true });
  for (const spec of MAPS) {
    const m = buildMap(spec, dir);
    const json = JSON.stringify(m);
    fs.writeFileSync(path.join(OUT, `${m.id}.json`), json + '\n');
    if (cmd === 'preview') fs.writeFileSync(path.join(dir, 'preview', `${m.id}.svg`), previewSvg(m));
    console.log(`${m.id}: ${m.w}x${m.h}, ${m.layers.length} layers, ${(json.length / 1024).toFixed(1)} KB`);
  }
}
