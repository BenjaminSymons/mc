// Serialisers that reproduce the hand-written layout of the files in data/, so that merges
// produce small diffs.

const compact = o => JSON.stringify(o).replace(/":/g, '": ').replace(/,(?=")/g, ', ').replace(/,(?=\{)/g, ', ');

const listOf = (entries, indent) =>
  entries.length ? `[\n${entries.map(e => `${indent}${compact(e)}`).join(',\n')}\n${indent.slice(1)}]` : '[]';

export function formatChapters(chapters) {
  return JSON.stringify(chapters, null, 1) + '\n';
}

export function formatPeople(people) {
  const person = p => {
    const lines = [`  "id": ${JSON.stringify(p.id)}`, `  "ch": ${p.ch}`];
    if (p.mentioned !== undefined) lines.push(`  "mentioned": ${p.mentioned}`);
    lines.push(`  "names": ${listOf(p.names, '   ')}`);
    if (p.grounding) lines.push(`  "grounding": ${listOf(p.grounding, '   ')}`);
    lines.push(`  "groups": ${p.groups.length === 1 ? `[${compact(p.groups[0])}]` : listOf(p.groups, '   ')}`);
    lines.push(`  "roles": ${p.roles.length === 1 ? `[${compact(p.roles[0])}]` : listOf(p.roles, '   ')}`);
    lines.push(`  "notes": ${listOf(p.notes, '   ')}`);
    if (p.sameAs) lines.push(`  "sameAs": ${listOf(p.sameAs, '   ')}`);
    return ` {\n${lines.join(',\n')}\n }`;
  };
  return `[\n${people.map(person).join(',\n')}\n]\n`;
}

export function formatRelations(relations) {
  return `[\n${relations.map(r => ` ${compact(r)}`).join(',\n')}\n]\n`;
}

export function formatGlossary(glossary) {
  const entry = g => {
    const { notes, ...head } = g;
    return ` ${compact(head).slice(0, -1)}, "notes": [\n${notes.map(n => `  ${compact(n)}`).join(',\n')}\n ]}`;
  };
  return `[\n${glossary.map(entry).join(',\n')}\n]\n`;
}

export function formatGroups(groups) {
  const group = g =>
    ` {\n  "id": ${JSON.stringify(g.id)},\n  "color": ${JSON.stringify(g.color)},\n  "ch": ${g.ch},\n  "labels": [\n${g.labels
      .map(l => `   ${compact(l)}`)
      .join(',\n')}\n  ]\n }`;
  return `[\n${groups.map(group).join(',\n')}\n]\n`;
}
