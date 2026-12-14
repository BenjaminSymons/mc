// Compact views of the data for the chapter agents (see reference/chapter-task.md).
//
//   node scripts/summary.mjs before <ch>   everything known by the end of chapter ch-1:
//                                          people (ids, names, forms, group, role, last notes),
//                                          groups and glossary terms
//   node scripts/summary.mjs slice <ch>    everything tagged exactly chapter ch, for review
//
// Output is plain text for agents, never for the listener: it contains names and notes.
import { loadData, atChapter, firstSeen } from './lib/data.mjs';

const [mode, chArg] = process.argv.slice(2);
const ch = Number(chArg);
if (!['before', 'slice'].includes(mode) || !(ch >= 1)) {
  console.error('usage: node scripts/summary.mjs before|slice <ch>');
  process.exit(2);
}
const data = loadData();
const out = [];
const nameOf = (id, upto) => {
  const p = data.people.find(x => x.id === id);
  return p ? (atChapter(p.names, upto)?.name ?? id) : id;
};

if (mode === 'before') {
  const upto = ch - 1;
  out.push(`# Data known by the end of chapter ${upto}`, '');
  out.push('## Groups (id: latest title)');
  for (const g of data.groups.filter(g => g.ch <= upto)) {
    const l = atChapter(g.labels, upto);
    out.push(`- ${g.id}: ${l.title}${l.desc ? ` - ${l.desc}` : ''}`);
  }
  out.push('', '## People', 'id | first seen (m = mentioned before appearing) | name | forms | group | role', '');
  for (const p of data.people.filter(p => firstSeen(p) <= upto)) {
    const names = p.names.filter(n => n.ch <= upto);
    const n = names[names.length - 1];
    const earlier = names.slice(0, -1).map(e => e.name).filter(x => x !== n.name);
    const group = atChapter(p.groups, upto)?.group;
    const role = atChapter(p.roles, upto)?.text ?? '';
    const seen = p.ch <= upto ? `ch ${p.ch}${p.mentioned ? ` (m ${p.mentioned})` : ''}` : `m ${p.mentioned} (not yet on page)`;
    out.push(
      `- ${p.id} | ${seen} | ${n.name}${earlier.length ? ` (earlier: ${earlier.join('; ')})` : ''} | forms: ${JSON.stringify(n.forms)} | ${group} | ${role}`,
    );
    const links = (p.sameAs ?? []).filter(s => s.ch <= upto).map(s => `${s.id} (from ch ${s.ch})`);
    if (links.length) out.push(`    same person as: ${links.join(', ')}`);
    for (const note of p.notes.filter(x => x.ch <= upto).slice(-2)) out.push(`    ch ${note.ch}: ${note.text}`);
  }
  out.push('', '## Relations (latest 60)');
  for (const r of data.relations.filter(r => r.ch <= upto).slice(-60)) {
    out.push(`- ch ${r.ch}: ${r.from} ${r.verb} ${r.to}`);
  }
  out.push('', '## Glossary terms (term: forms)');
  for (const g of data.glossary.filter(g => g.ch <= upto)) out.push(`- ${g.term}: ${JSON.stringify(g.forms)}`);
} else {
  const c = data.chapters.find(x => x.ch === ch);
  out.push(`# Data tagged chapter ${ch}`, '', `Title: ${c?.title}`, `Recap: ${c?.recap}`, '');
  for (const p of data.people) {
    const lines = [];
    if (p.ch === ch) lines.push(`first on page here`);
    if (p.mentioned === ch) lines.push(`first mentioned here`);
    for (const n of p.names.filter(x => x.ch === ch)) lines.push(`name: ${JSON.stringify(n)}`);
    for (const g of p.groups.filter(x => x.ch === ch)) lines.push(`group: ${g.group}`);
    for (const r of p.roles.filter(x => x.ch === ch)) lines.push(`role: ${r.text}`);
    for (const n of p.notes.filter(x => x.ch === ch)) lines.push(`note: ${n.text}${n.ungrounded ? ` [ungrounded: ${n.ungrounded}]` : ''}`);
    for (const s of (p.sameAs ?? []).filter(x => x.ch === ch)) lines.push(`same person as: ${s.id}`);
    if (lines.length) out.push(`## ${p.id} (${nameOf(p.id, ch)})`, ...lines.map(l => `- ${l}`), '');
  }
  out.push('## Relations');
  for (const r of data.relations.filter(r => r.ch === ch)) out.push(`- ${r.from} (${nameOf(r.from, ch)}) ${r.verb} ${r.to} (${nameOf(r.to, ch)})`);
  out.push('', '## Glossary');
  for (const g of data.glossary) {
    for (const n of g.notes.filter(x => x.ch === ch)) out.push(`- ${g.term}${g.ch === ch ? ` (new, forms ${JSON.stringify(g.forms)})` : ''}: ${n.text}`);
  }
}
console.log(out.join('\n'));
