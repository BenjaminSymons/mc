# Style examples from the existing data (chapters 1-20)

A chapter entry:

```
{"ch": 19, "title": "The Third Attack",
 "recap": "Faria makes Edmond learn the treasure letter by heart and advises him how to recover the treasure; Edmond draws him a plan of Monte Cristo, which he has sailed past. One night a third seizure strikes. Edmond gives him all the remaining drug, but Faria dies, telling him with his last words not to forget Monte Cristo. Hidden in the passage, Edmond hears the governor and the doctor confirm the death with a hot iron and have the body put in a sack to be buried that evening."}
```

A person with a name:

```
{"id": "faria", "ch": 14,
 "names": [{"ch": 14, "name": "Abbé Faria", "say": "ab-BAY fa-REE-ah", "fr": "Abbé Faria", "alias": ["abbe", "abbey", "farea", "fareea", "priest", "mad"], "forms": ["Faria"]}],
 "groups": [{"ch": 14, "group": "prison"}],
 "roles": [{"ch": 14, "text": "Prisoner No. 27, an Italian priest held since 1811"}],
 "notes": [
  {"ch": 14, "text": "Born in Rome and for twenty years secretary to a Cardinal Spada; arrested in 1811. Thought mad because he offers the government millions for his freedom, more each year."},
  {"ch": 16, "text": "Admits he is the prisoner thought mad, jailed for plotting to unite Italy. Shows Edmond a home-made chisel, describes the pens, ink and linen book he has made, and refuses to kill a guard to escape."}
 ]}
```

A person the text never names (forms is empty; say and fr describe):

```
{"id": "governor", "ch": 14, "mentioned": 8,
 "names": [{"ch": 8, "name": "The governor", "say": "", "fr": "le gouverneur", "alias": ["governor", "commandant"], "forms": []}],
 "groups": [{"ch": 8, "group": "prison"}],
 "roles": [{"ch": 8, "text": "Governor of the Château d’If"}],
 "notes": [{"ch": 8, "text": "Not on the page. Prisoners may not see him; on his orders Edmond is moved to a dungeon."}]}
```

Relations:

```
{"from": "faria", "verb": "teaches", "to": "edmond", "ch": 17}
{"from": "guido", "verb": "is the nephew and heir of", "to": "spada", "ch": 18}
```

Glossary:

```
{"ch": 16, "term": "Maigre days", "say": "MAY-gruh", "forms": ["maigre"], "notes": [
  {"ch": 16, "text": "Fast days, when Catholics ate fish instead of meat. Faria makes pens from the fish."}]}
{"ch": 10, "term": "Telegraph", "say": "", "forms": ["telegraph"], "notes": [
  {"ch": 10, "text": "Not electric: a chain of towers with moving arms that relayed signals across France in a few hours."}]}
```
