# Task: extract companion data for ONE chapter of The Count of Monte Cristo

You are helping build a spoiler-safe listening companion. You handle exactly one chapter.
Everything you write must come from THIS chapter's text. Do not use your memory of the novel.

## Read these files first (use the Read tool; read the chapter file completely)

1. The chapter text: `D:\Projects\github\mc\source\chapters\NNN.txt` (NNN given below).
2. The summary of the data that exists so far: the summary file given below. It lists every
   person already in the data (id, first chapter, names, exact name "forms", group, latest role),
   the groups, and the glossary terms already present.
3. Style examples: `D:\Projects\github\mc\reference\style-examples.md`.

## The gating rule (most important)

The listener has heard the book only up to this chapter. Each fact is recorded at the chapter
where the READER LEARNS IT, not where it becomes true.

- If this chapter shows a character the reader may have met before under another name, a
  disguise, or a false identity, do NOT link them and do NOT hint, unless this chapter's text
  makes the identity explicit (the narrator states it, or the character admits it on the page).
  Until then, treat them as a separate NEW person, described exactly as the text presents them
  (the name or description the text uses). If this chapter does make such a link explicit, record
  it in `sameAs`.
- A hint is not a reveal. When unsure, do not reveal.
- Write nothing about what will happen later: no foreshadowing, no "will become", no "later".
- Only things stated or shown in this chapter go in notes and the recap.

## What to produce

Write ONE JSON file to the output path given below, with this shape (comments explain fields;
do not include comments in the file):

```
{
  "ch": NNN,
  "title": "chapter title exactly as the first line of the file, minus the 'Chapter NNN.' prefix, with any em dash replaced by ' - '",
  "recap": "2 to 4 sentences. What happens in this chapter only.",
  "people": [
    {
      "ref": "existing id from the summary, OR 'NEW:<Name as the text spells it>' for someone not in the summary",
      "onPage": true,
      "name": {
        "name": "Display name, e.g. 'Abbé Faria', 'Baron Dandré'",
        "say": "English pronunciation guide, stressed syllable in CAPITALS, e.g. 'dahn-GLAR'. Add a short note where a silent letter trips people up. Empty string for plain English descriptions.",
        "fr": "What a French text-to-speech voice should say: the name in French (Italian names in Italian spelling). Empty string for descriptions like 'The governor'.",
        "alias": ["lower-case search terms: likely mishearings and simple spellings, 2 to 5"],
        "forms": ["the name strings EXACTLY as this chapter's text uses them, e.g. 'Faria', 'Cardinal Spada'. Each must occur verbatim in the chapter text (check with Grep). Keep them distinctive: a surname alone is fine when unique; avoid forms that match other people or common words. Use [] if the text never names the person."]
      },
      "group": "existing group id, or 'NEW:<short description of the circle this person belongs to>'. People who are only talked about and have never appeared belong in 'off'.",
      "role": "Short role text, 3 to 8 words, e.g. 'Governor of the Château d’If'. For existing people only if the role has changed in this chapter; otherwise null.",
      "note": "One or two sentences: what this person does or is revealed to be in THIS chapter.",
      "namedInText": "one form from the chapter text that names this person, or null if the chapter never names them",
      "ungrounded": "null, or if namedInText is null: how the chapter refers to them, e.g. 'called only the governor'"
    }
  ],
  "relations": [
    {"from": "ref", "verb": "short present-tense phrase read as 'from verb to', e.g. 'is the father of', 'employs'", "to": "ref"}
  ],
  "sameAs": [
    {"a": "ref", "b": "ref", "how": "how the text makes the identity explicit (describe it, no quotation needed)"}
  ],
  "glossary": [
    {
      "term": "Display term", "say": "pronunciation or empty string",
      "forms": ["exact strings as the text uses them; each must occur in this chapter"],
      "note": "one or two sentences explaining it for a listener",
      "existing": false
    }
  ],
  "remarks": "anything the merging agent should know: ambiguities, people whose identity the text deliberately withholds, forms you were unsure about."
}
```

Field rules:

- `onPage`: true if the person is present and acts or speaks in this chapter; false if only
  talked about.
- `name`: REQUIRED for NEW people. For existing people include it ONLY if this chapter gives them
  a new name or title (a new rank, a title the text now uses); otherwise omit the field.
- `role`: for existing people only if the role has changed in this chapter; otherwise null.
- `existing` on a glossary item: true if the term is already in the summary's glossary list and
  you are only adding a note for this chapter.

Include every person who appears or is talked about in the chapter, existing or new, each with a
note. Relations: only new ones this chapter establishes; skip ones the summary obviously already
has (father of, engaged to...) unless the text restates them for a new pair. Glossary: places,
institutions, foreign words, historical references, money, ships, nautical or legal terms a
listener may not know; 2 to 8 per chapter. Add an existing term only when this chapter adds
something to it.

## Writing style

- British spelling. Plain, direct sentences. No filler, few adjectives.
- Recaps: 2 to 4 sentences, what happens in that chapter only.
- Notes: one or two sentences.
- NEVER use the em dash character. Use ' - ' or recast.
- Inside data text use curly quotes only: ’ for apostrophes, “ ” for quotation marks. No straight
  ' or " inside any text value.
- Spell names exactly as this translation does (Marseilles, Leclere, Dantès, Mercédès,
  Château d’If).

## Final message

Write the JSON file, then reply with ONE line: the chapter number and counts (people on page,
people mentioned, new people, relations, glossary entries). No names, no plot.
