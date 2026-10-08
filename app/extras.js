// Extras: maps, plans, documents and timelines. Each figure arrives with its first chapter and
// gains labels and items chapter by chapter; only what has been decoded is ever drawn.
const esc = s =>
  String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const last = list => list[list.length - 1];

// ---------------------------------------------------------------------------------------------
// Folding payloads

export function foldExtras(s, d) {
  s.figs ??= new Map();
  for (const f of d.figs ?? []) s.figs.set(f.id, { ...f, ch: d.ch, labels: [], items: [] });
  for (const l of d.figLabels ?? []) s.figs.get(l.fig)?.labels.push({ ch: d.ch, title: l.title, desc: l.desc });
  for (const it of d.figItems ?? []) s.figs.get(it.fig)?.items.push({ ...it, ch: d.ch });
}

// ---------------------------------------------------------------------------------------------
// Shared bits

const fmtPts = pts => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join('');
const touched = (f, sel) => f.ch === sel || f.items.some(i => i.ch === sel) || f.labels.some(l => l.ch === sel);

// Label offsets are in em, so they stay the same on screen whatever the map's size.
const POS = {
  n: ['middle', '0', '-0.75em'], s: ['middle', '0', '1.35em'],
  e: ['start', '0.65em', '0.35em'], w: ['end', '-0.65em', '0.35em'],
  ne: ['start', '0.45em', '-0.45em'], nw: ['end', '-0.45em', '-0.45em'],
  se: ['start', '0.45em', '1.05em'], sw: ['end', '-0.45em', '1.05em'],
  c: ['middle', '0', '0.35em'],
};

// Places keyed by their first item: Map(first index -> [items]). pinOf maps every place item to
// that first index.
function pins(f) {
  const byKey = new Map();
  const out = new Map();
  f.items.forEach((it, k) => {
    if (it.type !== 'place') return;
    const key = `${it.name}|${it.xy}`;
    if (!byKey.has(key)) {
      byKey.set(key, k);
      out.set(k, []);
    }
    out.get(byKey.get(key)).push(it);
    it.pin = byKey.get(key);
  });
  return out;
}

function legend(f, sel) {
  pins(f);
  const rows = f.items
    .map((it, k) => ({ it, k: it.type === 'place' ? it.pin : k }))
    .filter(({ it }) => it.type === 'place' || it.type === 'route');
  if (!rows.length) return '';
  // Newest first, so this chapter's additions are at the top.
  rows.sort((a, b) => b.it.ch - a.it.ch || a.k - b.k);
  return `<ul class="legend">${rows
    .map(
      ({ it, k }) =>
        `<li class="${it.ch === sel ? 'now' : ''}" data-k="${k}" tabindex="0"><span class="tag">Ch ${it.ch}</span>` +
        `<span><b>${esc(it.name)}</b>${it.approx ? ' <i>(position approximate)</i>' : ''}${it.note ? ` ${esc(it.note)}` : ''}</span></li>`,
    )
    .join('')}</ul>`;
}

// ---------------------------------------------------------------------------------------------
// Maps and plans

function drawing(f, sel) {
  const parts = [];
  if (f.kind === 'map') {
    parts.push(`<rect class="ground" width="${f.w}" height="${f.h}"/>`);
    for (const l of f.layers) parts.push(`<path class="${esc(l.kind)}" d="${esc(l.d)}"/>`);
  } else {
    parts.push(`<rect class="ground plan" width="${f.w}" height="${f.h}"/>`);
    for (const it of f.items.filter(i => i.type === 'shape')) {
      const d =
        it.shape === 'rect'
          ? `M${it.pts[0][0]} ${it.pts[0][1]}H${it.pts[1][0]}V${it.pts[1][1]}H${it.pts[0][0]}Z`
          : fmtPts(it.pts) + (it.shape === 'poly' ? 'Z' : '');
      parts.push(`<path class="sh-${esc(it.style)}${it.ch === sel ? ' now' : ''}" d="${d}"/>`);
    }
  }
  f.items.forEach((it, k) => {
    if (it.type === 'route') {
      parts.push(
        `<path class="route r-${esc(it.style)}${it.ch === sel ? ' now' : ''}" data-k="${k}" d="${fmtPts(it.path)}" marker-end="url(#ah-${f.id}${it.ch === sel ? '-now' : ''})"/>`,
      );
    }
  });
  for (const it of f.items.filter(i => i.type === 'label')) {
    parts.push(
      `<text class="area${it.size ? ` a-${esc(it.size)}` : ''}" x="${it.xy[0]}" y="${it.xy[1]}" text-anchor="middle">${esc(it.text)}</text>`,
    );
  }
  // A place noted in several chapters is one pin, placed and labelled by its first entry. A
  // centred label (pos c) names an area and has no dot.
  for (const [k, entries] of pins(f)) {
    const it = f.items[k];
    const [anchor, dx, dy] = POS[it.pos ?? 'e'];
    const [x, y] = it.xy;
    const now = entries.some(e => e.ch === sel);
    parts.push(
      `<g class="pl${now ? ' now' : ''}${it.approx ? ' approx' : ''}" data-k="${k}" data-xy="${x},${y}" data-pos="${it.pos ?? 'e'}">` +
        (it.pos === 'c' ? '' : `<path class="dot" d="M${x} ${y}h0"/>`) +
        `<text x="${x}" y="${y}" dx="${dx}" dy="${dy}" text-anchor="${anchor}">${esc(it.name)}</text></g>`,
    );
  }
  const arrow = (id, cls) =>
    `<marker id="${id}" class="${cls}" viewBox="0 0 10 10" refX="7" refY="5" markerUnits="userSpaceOnUse" markerWidth="10" markerHeight="10" orient="auto-start-reverse"><path d="M0 1L9 5L0 9z"/></marker>`;
  const title = last(f.labels).title;
  return `<div class="mapbox"><svg class="map${f.kind === 'plan' ? ' isplan' : ''}${f.layers?.some(l => l.kind === 'street') ? ' city' : ''}" viewBox="0 0 ${f.w} ${f.h}" role="img" aria-label="${esc(title)}">
    <defs>${arrow(`ah-${f.id}`, 'ah')}${arrow(`ah-${f.id}-now`, 'ah now')}</defs>${parts.join('')}</svg></div>
    <div class="figtools"><button class="btn zoom" type="button" aria-pressed="false">Enlarge</button><span class="maphint"></span>${
      f.kind === 'map' ? `<span class="credit">${f.credit === 'osm' ? 'Map data © OpenStreetMap contributors' : 'Map data: Natural Earth'}</span>` : ''
    }</div>${legend(f, sel)}`;
}

// Keep labels, dots and arrowheads the same size on screen as the map scales.
const sizer =
  'ResizeObserver' in window
    ? new ResizeObserver(entries => {
        for (const e of entries) scaleMap(e.target);
      })
    : null;

function scaleMap(svg) {
  const vb = svg.viewBox.baseVal;
  const w = svg.getBoundingClientRect().width;
  if (!w || !vb?.width) return;
  const u = vb.width / w;
  if (svg._u === u) return;
  svg._u = u;
  svg.style.setProperty('--u', String(u));
  for (const m of svg.querySelectorAll('marker')) {
    m.setAttribute('markerWidth', String(10 * u));
    m.setAttribute('markerHeight', String(10 * u));
  }
  placeLabels(svg, u, vb);
}

// Labels stay a fixed size on screen, so how many fit depends on the screen. Place them
// greedily: this chapter's pins first, then the rest in the order they entered the story. Each
// label tries its preferred side, then the others; one that fits nowhere is hidden (its dot and
// legend row remain, and highlighting the pin shows it).
const ORDER = ['e', 'w', 'ne', 'nw', 'se', 'sw', 'n', 's'];
function placeLabels(svg, u, vb) {
  const pad = 1.5 * u;
  const taken = [];
  const overlaps = (b, t) => b.x < t.x + t.width && t.x < b.x + b.width && b.y < t.y + t.height && t.y < b.y + b.height;
  // This chapter's labels may cover other pins' dots if there is no other room.
  const hits = (b, now) => taken.some(t => !(now && t.dot) && overlaps(b, t));
  const inside = b => b.x >= 0 && b.y >= 0 && b.x + b.width <= vb.width && b.y + b.height <= vb.height;
  const grow = b => ({ x: b.x - pad, y: b.y - pad, width: b.width + 2 * pad, height: b.height + 2 * pad });
  // Sea names go down first; smaller area names come last and give way to pins.
  const areas = [...svg.querySelectorAll('text.area')];
  for (const t of areas.filter(t => t.classList.contains('a-big'))) taken.push(grow(t.getBBox()));
  const pins = [...svg.querySelectorAll('g.pl')];
  const r = 5 * u;
  for (const g of pins) {
    if (g.querySelector('.dot')) {
      const [x, y] = g.dataset.xy.split(',').map(Number);
      taken.push({ x: x - r, y: y - r, width: 2 * r, height: 2 * r, dot: true });
    }
  }
  const isNow = g => g.classList.contains('now');
  const ranked = pins.filter(g => g.dataset.pos !== 'c').sort((a, b) => isNow(b) - isNow(a) || a.dataset.k - b.dataset.k);
  for (const g of ranked) {
    const t = g.querySelector('text');
    const tries = [g.dataset.pos, ...ORDER.filter(p => p !== g.dataset.pos)];
    let placed = false;
    for (const loose of isNow(g) ? [false, true] : [false]) {
      for (const p of tries) {
        setPos(t, p);
        const b = grow(t.getBBox());
        if (inside(b) && !hits(b, loose)) {
          taken.push(b);
          placed = true;
          break;
        }
      }
      if (placed) break;
    }
    if (!placed) setPos(t, g.dataset.pos);
    g.classList.toggle('nolabel', !placed);
  }
  for (const t of areas.filter(t => !t.classList.contains('a-big'))) {
    const b = grow(t.getBBox());
    const fits = inside(b) && !hits(b, false);
    if (fits) taken.push(b);
    t.classList.toggle('nolabel', !fits);
  }
  const hidden = ranked.filter(g => g.classList.contains('nolabel')).length;
  const hint = svg.closest('.fbody')?.querySelector('.maphint');
  if (hint) hint.textContent = hidden ? 'Some names are hidden at this size. Enlarge the map, or tap a row below to find a place.' : '';
}

function setPos(t, p) {
  const [anchor, dx, dy] = POS[p];
  t.setAttribute('text-anchor', anchor);
  t.setAttribute('dx', dx);
  t.setAttribute('dy', dy);
}

// ---------------------------------------------------------------------------------------------
// Documents

const marks = s =>
  esc(s)
    .replace(/⟦(.*?)⟧/g, '<span class="restored">$1</span>')
    .replace(/⟪(.*?)⟫/g, '<s>$1</s>')
    .replace(/⋯/g, '<span class="gap">…</span>');

// Letters run their lines together into paragraphs, broken at blank lines, so they wrap to the
// screen. Burnt papers, registers and printed notices keep their lines, which matter there.
function paragraphs(p) {
  if (p.hand !== 'script' && p.hand !== 'left') return p.lines;
  const out = [];
  let cur = [];
  for (const l of p.lines) {
    if (l.trim()) cur.push(l.trim());
    else {
      if (cur.length) out.push(cur.join(' '));
      cur = [];
      out.push('');
    }
  }
  if (cur.length) out.push(cur.join(' '));
  return out;
}

function documentView(f, sel) {
  const pages = f.items.filter(i => i.type === 'page');
  const current = pages.findLastIndex(p => p.ch === sel);
  const show = current >= 0 ? current : 0;
  const tabs =
    pages.length > 1
      ? `<div class="views" role="group" aria-label="Versions">${pages
          .map((p, i) => `<button class="btn${p.ch === sel ? ' fresh' : ''}" type="button" data-view="${i}" aria-pressed="${i === show}">${esc(p.view)}</button>`)
          .join('')}</div>`
      : '';
  return `${tabs}${pages
    .map(
      (p, i) => `<div class="pagewrap" data-page="${i}"${i === show ? '' : ' hidden'}>
        <div class="paper hand-${esc(p.hand)}">${paragraphs(p).map(l => (l.trim() ? `<p>${marks(l)}</p>` : '<p class="blank"></p>')).join('')}</div>
        ${p.note ? `<p class="docnote"><span class="tag">Ch ${p.ch}</span> ${esc(p.note)}</p>` : ''}</div>`,
    )
    .join('')}`;
}

// ---------------------------------------------------------------------------------------------
// Timelines

function timelineView(f, sel) {
  const events = f.items.filter(i => i.type === 'event').map((e, k) => ({ ...e, k }));
  events.sort((a, b) => (a.when < b.when ? -1 : a.when > b.when ? 1 : a.k - b.k));
  let html = '<ol class="tl">';
  let year = null;
  for (const e of events) {
    const y = e.when.slice(0, 4);
    if (y !== year) {
      if (year !== null) html += '</ol></li>';
      html += `<li class="yr"><b>${y}</b><ol>`;
      year = y;
    }
    html += `<li class="ev${e.history ? ' hist' : ''}${e.ch === sel ? ' now' : ''}"><span class="d">${esc(e.date)}</span><span class="t">${esc(e.text)}</span><span class="tag">Ch ${e.ch}</span></li>`;
  }
  if (year !== null) html += '</ol></li>';
  return `${html}</ol><p class="tlkey"><span class="ev hist">In italics:</span> events in France and Europe at large.</p>`;
}

// ---------------------------------------------------------------------------------------------
// The section

const userOpen = new Map(); // figure id -> open, when the reader has toggled it this session

function body(f, sel) {
  if (f.kind === 'map' || f.kind === 'plan') return drawing(f, sel);
  if (f.kind === 'document') return documentView(f, sel);
  return timelineView(f, sel);
}

export function renderExtras(root, state, sel, { onlyThis = false } = {}) {
  const figs = [...(state.figs?.values() ?? [])].filter(f => !onlyThis || touched(f, sel));
  const latest = f => Math.max(f.ch, ...f.items.map(i => i.ch), ...f.labels.map(l => l.ch));
  figs.sort((a, b) => touched(b, sel) - touched(a, sel) || latest(b) - latest(a) || a.ch - b.ch);
  root.hidden = !figs.length;
  root.querySelector('.figs').innerHTML = figs
    .map(f => {
      const label = last(f.labels);
      const badge = f.ch === sel ? `New in chapter ${sel}` : touched(f, sel) ? `Added to in chapter ${sel}` : '';
      const open = userOpen.get(f.id) ?? touched(f, sel);
      return `<details class="fig k-${f.kind}" data-fig="${esc(f.id)}"${open ? ' open' : ''}>
        <summary><span class="ftitle">${esc(label.title)}</span>${badge ? `<span class="new">${badge}</span>` : ''}
        ${label.desc ? `<span class="fdesc">${esc(label.desc)}</span>` : ''}</summary>
        <div class="fbody">${open ? body(f, sel) : ''}</div></details>`;
    })
    .join('');
  for (const svg of root.querySelectorAll('svg.map')) {
    scaleMap(svg);
    sizer?.observe(svg);
  }
  root._extras = { state, sel };
}

// One set of listeners for the section; they read the latest state from the root.
export function wireExtras(root) {
  root.addEventListener(
    'toggle',
    e => {
      const det = e.target.closest?.('details.fig');
      if (!det || !root._extras) return;
      userOpen.set(det.dataset.fig, det.open);
      const fb = det.querySelector('.fbody');
      if (det.open && !fb.innerHTML.trim()) {
        const f = root._extras.state.figs.get(det.dataset.fig);
        fb.innerHTML = body(f, root._extras.sel);
        for (const svg of fb.querySelectorAll('svg.map')) {
          scaleMap(svg);
          sizer?.observe(svg);
        }
      }
    },
    true,
  );
  root.addEventListener('click', e => {
    const zoom = e.target.closest('.zoom');
    if (zoom) {
      const box = zoom.closest('.fbody').querySelector('.mapbox');
      const on = !box.classList.contains('big');
      box.classList.toggle('big', on);
      zoom.setAttribute('aria-pressed', String(on));
      zoom.textContent = on ? 'Fit to width' : 'Enlarge';
      const svg = box.querySelector('svg');
      scaleMap(svg);
      if (on) centreOnNow(box, svg);
      return;
    }
    const view = e.target.closest('[data-view]');
    if (view) {
      const fb = view.closest('.fbody');
      for (const b of fb.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', String(b === view));
      for (const p of fb.querySelectorAll('[data-page]')) p.hidden = p.dataset.page !== view.dataset.view;
      return;
    }
    const row = e.target.closest('.legend li');
    if (row) highlight(row);
  });
  root.addEventListener('keydown', e => {
    const row = e.target.closest?.('.legend li');
    if (row && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      highlight(row);
    }
  });
}

// When enlarged, start with this chapter's pins in view.
function centreOnNow(box, svg) {
  const now = [...svg.querySelectorAll('.pl.now .dot, .route.now')].map(el => el.getBoundingClientRect());
  if (!now.length) return;
  const b = box.getBoundingClientRect();
  const cx = now.reduce((n, r) => n + r.left + r.width / 2, 0) / now.length;
  const cy = now.reduce((n, r) => n + r.top + r.height / 2, 0) / now.length;
  box.scrollLeft += cx - b.left - b.width / 2;
  box.scrollTop += cy - b.top - b.height / 2;
}

function highlight(row) {
  const fb = row.closest('.fbody');
  const k = row.dataset.k;
  for (const el of fb.querySelectorAll('.hi')) el.classList.remove('hi');
  const target = fb.querySelector(`svg [data-k="${k}"]`);
  if (!target) return;
  target.classList.add('hi');
  target.parentNode.appendChild(target); // draw it on top
  row.classList.add('hi');
  const box = fb.querySelector('.mapbox');
  if (box.classList.contains('big')) {
    const r = target.getBoundingClientRect(), b = box.getBoundingClientRect();
    box.scrollBy({ left: r.left - b.left - b.width / 2, top: r.top - b.top - b.height / 2, behavior: 'smooth' });
  }
  const svgBox = box.getBoundingClientRect();
  if (svgBox.top < 0 || svgBox.bottom > innerHeight) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
