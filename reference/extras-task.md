# Task: write extras (maps, documents, timeline) for The Count of Monte Cristo

You are adding bonus content to a spoiler-safe listening companion. The listener picks the
chapter they have reached and sees only what is known by the end of that chapter. Extras are
gated item by item in exactly the same way as the character cards.

Everything you write must come from the chapter text in `D:\Projects\github\mc\source\chapters\NNN.txt`.
Do not use your memory of the novel. You may use general knowledge of geography and history
(where a fort stands, when Napoleon landed), never of the plot.

## The gating rule

Each item is tagged with the chapter where the READER LEARNS IT.

- A place appears on a map at the first chapter whose text names it (or, for the main setting,
  where the action happens there). Its note says only what that chapter tells the reader.
- If a later chapter adds something important about a place already on the map, add another
  item with the same `name` and the same coordinates at that later chapter. The page draws one
  pin and lists both notes, each with its chapter.
- Never foreshadow: no "will", "later", "where X will...". No hints at hidden identities,
  disguises or motives the text has not made explicit in that chapter.
- People: only name a person in a note if the text has given that name by the item's chapter.
  `people-forms.json` (path given below) lists every person's name forms and the chapter each
  form is revealed. If unsure, describe the person by role ("the young sailor", "the
  shipowner") rather than by name. A validator rejects any name form used before its chapter.
- When unsure, gate it later.

## Output

Write a JSON array to the output path you are given. Each element is one figure:

```
{
  "id": "x01",                       neutral id, given to you
  "ch": 1,                           first chapter the figure is shown
  "kind": "map" | "document" | "timeline",
  "base": "m03",                     maps only: the base map id, given to you
  "labels": [{"ch": 1, "title": "Marseilles and its islands", "desc": "One plain sentence."}],
  "items": [ ... sorted by ch ... ]
}
```

`labels` work like a log where the latest entry at or before the chosen chapter is shown. The
first label must be at the figure's `ch`. Add a later label only if the title or description
should change (for example to mention a new area the map now covers).

### Map items

```
{"ch": 8, "type": "place", "at": [43.27986, 5.32528], "name": "Château d’If",
 "forms": ["Château d’If"], "note": "…", "pos": "e", "approx": true}
```

- `at` is [latitude, longitude], decimal degrees, 5 decimals. It must lie inside the base map.
- `name` is the label drawn on the map, spelled as the text spells it (this translation uses
  Marseilles, Leghorn, Porto-Ferrajo, and so on). Keep labels short: "Fort Saint-Jean", not
  "the fort of Saint-Jean at the mouth of the harbour".
- `forms`: one or more exact strings from the chapter text that name the place. A validator
  checks each form occurs (as whole words, ignoring case and accents) in the text at or before
  the item's chapter. If the text uses a descriptive phrase only ("the harbour"), use that, or
  leave `forms` empty for a generic place the text does not name. Keep forms distinctive.
- `note`: one or two short sentences: what the reader learns about this place in this chapter.
- `pos`: where the label sits relative to the dot: n, ne, e, se, s, sw, w, nw (default e).
  Choose to avoid clashing with nearby labels and to keep labels inside the map frame.
- `approx`: true when the position is uncertain (a vanished inn, a building that moved, a spot
  the text only describes). It is drawn differently and the legend says so.

```
{"ch": 21, "type": "route", "path": [[lat, lon], [lat, lon], ...], "name": "…",
 "note": "…", "style": "sea" | "road" | "foot" | "swim"}
```

- A route is a journey the text describes, in order, with enough points to follow the coast
  or road plausibly (sea routes must not cross land). The arrow is drawn at the last point.

```
{"ch": 1, "type": "label", "at": [lat, lon], "text": "Mediterranean", "forms": ["Mediterranean"], "size": "big" | "land"}
```

- Italic area labels for seas, regions, islands drawn too small to carry a pin. `size` "big"
  for seas, "land" for labels set on land; omit for small water labels.

### Document items

```
{"ch": 18, "type": "page", "view": "As found", "hand": "faded",
 "lines": ["line one", "line two", ...], "note": "…", "verbatim": true}
```

- `lines` reproduce the written words exactly as the chapter text gives them, one paper line per
  string. `verbatim: true` makes a validator check them against that chapter's text (case,
  accents, quote style and line wrapping are ignored). Use ⋯ (U+22EF) where you leave text out.
  Wrap words the text marks as restored or supplied in ⟦ ⟧.
- `hand`: script (pen), left (disguised left-handed writing), print (a printed notice),
  register (a ledger), faded (old or invisible ink).
- Several pages in one figure become versions the reader can switch between (`view` is the
  button label).

### Timeline items

```
{"ch": 1, "type": "event", "date": "24 February 1815", "when": "1815-02-24",
 "text": "…", "history": true}
```

- `when` sorts the events: YYYY, YYYY-MM or YYYY-MM-DD. `date` is how it is shown.
- `history: true` marks background events in France and Europe (shown in italics). Add one only
  where the chapter's text refers to it or the story's date has reached it, and gate it to that
  chapter.

## House style (a validator enforces the first two)

- No em dashes (use a plain hyphen with spaces, or recast). No straight quotes: use ’ “ ”.
- British spelling. Plain, direct sentences. No filler, few adjectives.
- Pin names and notes are short. Notes do not repeat the name.

## Reporting

Your final reply is one line: the output path and counts (figures, items per chapter range).
Do not summarise the plot, and do not mention names, places or events from the chapters in your
reply. The person reading it has not finished the book.
