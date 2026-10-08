// Turns data/ into one payload per chapter holding only what that chapter adds. The page loads
// and folds together the payloads up to the chosen chapter, so nothing later reaches the browser
// as readable text.
//
// Fields the page does not need (name forms, grounding overrides, "ungrounded" reasons) are left
// out.
import { frameFor, lonLatToMap } from './geo.mjs';

export function chapterDeltas(data) {
  const last = data.chapters.length;
  const deltas = data.chapters.map(c => ({
    ch: c.ch,
    chapter: { title: c.title, recap: c.recap },
  }));
  const push = (ch, field, value) => {
    if (ch < 1 || ch > last) throw new Error(`entry tagged ch ${ch} is outside chapters 1-${last}`);
    (deltas[ch - 1][field] ??= []).push(value);
  };

  data.groups.forEach((g, order) => {
    push(g.ch, 'groups', { id: g.id, color: g.color, order });
    for (const l of g.labels) push(l.ch, 'labels', { group: g.id, title: l.title, desc: l.desc });
  });

  for (const p of data.people) {
    if (p.mentioned !== undefined) push(p.mentioned, 'seen', { id: p.id, how: 'mentioned' });
    push(p.ch, 'seen', { id: p.id, how: 'page' });
    for (const n of p.names) push(n.ch, 'names', { id: p.id, name: n.name, say: n.say, fr: n.fr, alias: n.alias });
    for (const g of p.groups) push(g.ch, 'personGroups', { id: p.id, group: g.group });
    for (const r of p.roles) push(r.ch, 'roles', { id: p.id, text: r.text });
    for (const n of p.notes) push(n.ch, 'notes', { id: p.id, text: n.text });
  }

  // sameAs may be declared on either card; ship each link once.
  const links = new Set();
  for (const p of data.people) {
    for (const s of p.sameAs ?? []) {
      const key = [p.id, s.id].sort().join('|');
      if (links.has(key)) continue;
      links.add(key);
      push(s.ch, 'sameAs', { a: p.id, b: s.id });
    }
  }

  for (const r of data.relations) push(r.ch, 'relations', { from: r.from, verb: r.verb, to: r.to });

  data.glossary.forEach((g, i) => {
    const key = `g${i}`;
    push(g.ch, 'terms', { key, term: g.term, say: g.say });
    for (const n of g.notes) push(n.ch, 'termNotes', { key, text: n.text });
  });

  // Extras: the figure (with its base map) arrives at its first chapter, labels and items at
  // theirs. Map coordinates are projected here, so the page only ever sees map units.
  for (const x of data.extras ?? []) {
    let toXY = p => p;
    const fig = { id: x.id, kind: x.kind };
    if (x.kind === 'map') {
      const m = data.basemaps[x.base];
      const f = frameFor(m.bbox, m.w);
      toXY = ([lat, lon]) => lonLatToMap(f, [lon, lat]).map(v => Math.round(v * 10) / 10);
      Object.assign(fig, { w: m.w, h: m.h, credit: m.credit, layers: m.layers });
    } else if (x.kind === 'plan') Object.assign(fig, { w: x.w, h: x.h });
    push(x.ch, 'figs', fig);
    for (const l of x.labels) push(l.ch, 'figLabels', { fig: x.id, title: l.title, desc: l.desc });
    for (const it of x.items) {
      const { ch, forms, verbatim, at, xy, path, pts, ...rest } = it;
      const out = { fig: x.id, ...rest };
      if (at || xy) out.xy = toXY(at ?? xy);
      if (path) out.path = path.map(toXY);
      if (pts) out.pts = pts;
      push(ch, 'figItems', out);
    }
  }

  return deltas;
}

// Non-spoiler facts the page needs before decoding anything.
export function manifest(data) {
  return { last: data.chapters.length };
}
