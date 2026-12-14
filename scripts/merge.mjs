// Merges per-chapter proposals (written by the chapter subagents, see reference/chapter-task.md)
// into data/.
//
//   node scripts/merge.mjs plan  <dir> <from> <to>            list NEW refs that need a mapping
//   node scripts/merge.mjs apply <dir> <from> <to> <map.json> merge into data/
//
// <dir> holds NNN.json proposals. <map.json> is written by hand after "plan":
//   { "people": { "NEW:Name": "p021" | "<existing id>" }, "groups": { "NEW:desc": "g001" | "<id>" },
//     "names": { "<id>": [ch, ...] } }
// A person mapped to null is dropped (a walk-on), with any relation or link that involves them.
// A NEW ref mapped to an id that existed before the merge keeps that person's group: the
// proposal did not know the person.
// "names" lists the chapters whose proposed name block should become a new names entry for a
// person who already has one (a new title, an extra form); a new person always takes the name
// from the first proposal that introduces them.
// New group ids must already exist in data/groups.json. Output is spoiler-safe: ids, chapter
// numbers and counts only (the NEW refs printed by "plan" are the proposal keys, which the main
// agent reads; they are never shown to the listener).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, loadData, loadSource, fold } from './lib/data.mjs';
import { formatChapters, formatGlossary, formatPeople, formatRelations } from './lib/format.mjs';

const [mode, dir, fromArg, toArg, mapFile] = process.argv.slice(2);
if (!['plan', 'apply'].includes(mode) || !dir || !fromArg || !toArg) {
  console.error('usage: node scripts/merge.mjs plan|apply <dir> <from> <to> [map.json]');
  process.exit(2);
}
const from = Number(fromArg);
const to = Number(toArg);

const proposals = [];
for (let ch = from; ch <= to; ch++) {
  const file = path.join(dir, `${String(ch).padStart(3, '0')}.json`);
  if (!fs.existsSync(file)) {
    console.error(`missing proposal for ch ${ch}`);
    process.exit(1);
  }
  const p = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (p.ch !== ch) {
    console.error(`proposal ${file} says ch ${p.ch}`);
    process.exit(1);
  }
  proposals.push(p);
}

const data = loadData();
const ids = new Set(data.people.map(p => p.id));
const groupIds = new Set(data.groups.map(g => g.id));
const isNew = ref => typeof ref === 'string' && ref.startsWith('NEW:');

if (mode === 'plan') {
  const people = new Map();
  const groups = new Map();
  for (const p of proposals) {
    for (const x of p.people ?? []) {
      if (isNew(x.ref)) {
        const e = people.get(x.ref) ?? { chapters: [], groups: new Set() };
        e.chapters.push(`${p.ch}${x.onPage ? '' : 'm'}`);
        e.groups.add(x.group);
        people.set(x.ref, e);
      } else if (!ids.has(x.ref)) {
        console.log(`ch ${p.ch}: unknown existing ref ${JSON.stringify(x.ref)}`);
      }
      if (isNew(x.group)) groups.set(x.group, [...(groups.get(x.group) ?? []), p.ch]);
      else if (!groupIds.has(x.group)) console.log(`ch ${p.ch}: unknown group ${JSON.stringify(x.group)} for ${x.ref}`);
    }
  }
  console.log('NEW people (chapters; m = mentioned only):');
  for (const [ref, e] of people) console.log(`  ${JSON.stringify(ref)}  ${e.chapters.join(' ')}  groups: ${[...e.groups].join(' | ')}`);
  console.log('NEW groups:');
  for (const [ref, chs] of groups) console.log(`  ${JSON.stringify(ref)}  ${chs.join(' ')}`);
  process.exit(0);
}

// ---------------------------------------------------------------------------------------------
// apply

const map = { people: {}, groups: {}, names: {}, ...(mapFile ? JSON.parse(fs.readFileSync(mapFile, 'utf8')) : {}) };
const preexisting = new Set(ids);
const resolvePerson = (ref, ch) => {
  if (isNew(ref) && ref in map.people && map.people[ref] === null) return null;
  const id = isNew(ref) ? map.people[ref] : ref;
  if (!id) throw new Error(`ch ${ch}: no mapping for ${JSON.stringify(ref)}`);
  return id;
};
const resolveGroup = (ref, ch) => {
  const id = isNew(ref) ? map.groups[ref] : ref;
  if (!id || !groupIds.has(id)) throw new Error(`ch ${ch}: no group mapping for ${JSON.stringify(ref)}`);
  return id;
};

// House style applied mechanically; anything else is left for the validator.
const tidy = s =>
  typeof s === 'string'
    ? s
        .replace(/\s*—\s*/g, ' - ')
        .replace(/(\p{L})'(\p{L})/gu, '$1’$2')
        .replace(/\s+/g, ' ')
        .trim()
    : s;

const source = loadSource();
const titleOf = ch => source.index.find(e => e.ch === ch).title.replace(/\s*—\s*/g, ' - ');

const byId = new Map(data.people.map(p => [p.id, p]));
const last = list => list[list.length - 1];
const sortCh = list => list.sort((a, b) => a.ch - b.ch);

const counts = { chapters: 0, people: 0, notes: 0, relations: 0, sameAs: 0, terms: 0, termNotes: 0 };

for (const p of proposals) {
  const ch = p.ch;
  if (data.chapters.some(c => c.ch === ch)) throw new Error(`ch ${ch} already in chapters.json`);
  if (ch !== data.chapters.length + 1) throw new Error(`ch ${ch} is not the next chapter`);
  const t = data.tracks[String(ch)];
  data.chapters.push({ ch, title: titleOf(ch), disc: t.disc, track: t.track, recap: tidy(p.recap), verified: true });
  counts.chapters++;

  for (const x of p.people ?? []) {
    const id = resolvePerson(x.ref, ch);
    if (id === null) continue;
    let person = byId.get(id);
    const keepGroup = !x.group || (isNew(x.ref) && preexisting.has(id));
    const group = keepGroup && person ? last(person.groups).group : resolveGroup(x.group, ch);
    if (!person) {
      if (!x.name) throw new Error(`ch ${ch}: new person ${id} has no name`);
      person = { id, ch, names: [], groups: [{ ch, group }], roles: [], notes: [] };
      if (!x.onPage) person.offSince = ch; // never on the page yet (internal marker, removed below)
      data.people.push(person);
      byId.set(id, person);
      ids.add(id);
      counts.people++;
    } else if (x.onPage && person.offSince !== undefined) {
      // First time on the page for someone so far only talked about.
      person.mentioned = person.offSince;
      person.ch = ch;
      delete person.offSince;
    } else if (x.onPage && person.ch < ch && person.groups.every(g => g.group === 'off')) {
      // Same, for someone merged in an earlier run: only ever in the offstage group.
      person.mentioned ??= person.ch;
      person.ch = ch;
    }
    if (x.name && (!person.names.length || (map.names[id] ?? []).includes(ch))) {
      const prev = last(person.names);
      const forms = [...new Set([...(prev?.forms ?? []), ...(x.name.forms ?? [])])];
      if (!prev || prev.name !== x.name.name || forms.length !== prev.forms.length) {
        const entry = {
          ch: prev ? ch : person.ch,
          name: tidy(x.name.name),
          say: tidy(x.name.say ?? ''),
          fr: tidy(x.name.fr ?? ''),
          alias: [...new Set((x.name.alias ?? []).map(a => a.toLowerCase()))],
          forms,
        };
        if (prev && prev.ch === entry.ch) person.names[person.names.length - 1] = entry;
        else person.names.push(entry);
      }
    }
    // A chapter that only talks about someone does not move them between groups.
    if (x.onPage && last(person.groups).group !== group) person.groups.push({ ch, group });
    if (x.role && last(person.roles)?.text !== tidy(x.role)) person.roles.push({ ch, text: tidy(x.role) });
    if (x.note) {
      const note = { ch, text: tidy(x.note) };
      if (x.ungrounded && !x.namedInText) note.ungrounded = tidy(x.ungrounded);
      person.notes.push(note);
      counts.notes++;
    }
  }

  for (const r of p.relations ?? []) {
    const rel = { from: resolvePerson(r.from, ch), verb: tidy(r.verb), to: resolvePerson(r.to, ch), ch };
    if (rel.from === null || rel.to === null || rel.from === rel.to) continue;
    if (data.relations.some(e => e.from === rel.from && e.to === rel.to && fold(e.verb) === fold(rel.verb))) continue;
    data.relations.push(rel);
    counts.relations++;
  }

  for (const s of p.sameAs ?? []) {
    const aId = resolvePerson(s.a, ch);
    const b = resolvePerson(s.b, ch);
    if (aId === null || b === null || aId === b) continue;
    const a = byId.get(aId);
    (a.sameAs ??= []).push({ ch, id: b });
    counts.sameAs++;
  }

  for (const g of p.glossary ?? []) {
    const forms = (g.forms ?? []).map(f => f.trim()).filter(Boolean);
    const hit = data.glossary.find(
      e => fold(e.term) === fold(g.term) || e.forms.some(f => forms.some(x => fold(x) === fold(f))),
    );
    if (hit) {
      // A term proposed again as new is a duplicate, not a new note.
      if (!g.existing || hit.notes.some(n => n.ch === ch)) continue;
      hit.notes.push({ ch, text: tidy(g.note) });
      counts.termNotes++;
    } else {
      data.glossary.push({ ch, term: tidy(g.term), say: tidy(g.say ?? ''), forms, notes: [{ ch, text: tidy(g.note) }] });
      counts.terms++;
    }
  }
}

for (const person of data.people) {
  delete person.offSince;
  for (const k of ['names', 'groups', 'roles', 'notes']) sortCh(person[k]);
  if (person.sameAs) sortCh(person.sameAs);
}
sortCh(data.relations);
sortCh(data.glossary);

const write = (name, text) => fs.writeFileSync(path.join(ROOT, 'data', `${name}.json`), text);
write('chapters', formatChapters(data.chapters));
write('people', formatPeople(data.people));
write('relations', formatRelations(data.relations));
write('glossary', formatGlossary(data.glossary));
console.log(
  `merged ch ${from}-${to}: ${counts.chapters} chapters, ${counts.people} new people, ${counts.notes} notes, ` +
    `${counts.relations} relations, ${counts.sameAs} links, ${counts.terms} terms, ${counts.termNotes} term notes`,
);
