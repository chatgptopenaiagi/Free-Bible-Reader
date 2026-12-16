# Exemple de căutare · Search examples · Suchbeispiele

**Română** · Alege **Biblia Liberă**, **Ignoră diacriticele** și tipul potrivirii din tabel. Pentru o expresie exactă poți folosi ghilimele drepte. Pentru operatori scrie `AND`, `OR`, `NOT` cu litere mari. Numerele de mai jos se referă la ediția inclusă în 0.4.3.

**English** · Select **Biblia Liberă**, enable **Ignore diacritics**, and choose the indicated mode. The table uses case-insensitive comparison without historical variants. Type Boolean operators in uppercase. The numbers were measured on the included edition.

**Deutsch** · Wähle **Biblia Liberă**, aktiviere **Diakritische Zeichen ignorieren** und wähle die angegebene Suchart. Schreibe `AND`, `OR` und `NOT` in Großbuchstaben. Die Zahlen beziehen sich auf die mitgelieferte Ausgabe. Groß- und Kleinschreibung und historische Varianten waren ausgeschaltet.

## Biblia Liberă · Romanian draft New Testament

| Query | Match type | Results | First reference |
| --- | --- | ---: | --- |
| `Dumnezeu` | All words | 1,091 | Matthew 1:23 |
| `credință dragoste` | All words | 7 | 1 Corinthians 13:2 |
| `"Imparatia lui Dumnezeu"` | Exact phrase | 64 | Matthew 6:33 |
| `Imparatia lui Dumnezeu` | All words | 66 | Matthew 6:33 |
| `"Fiul omului"` | Exact phrase | 72 | Matthew 8:20 |
| `"viața veșnică"` | Exact phrase | 40 | Matthew 19:16 |
| `iub*` | Words or reference | 133 | Matthew 5:43 |
| `credin` | Part of a word | 368 | Matthew 6:30 |
| `credință AND dragoste` | Boolean | 7 | 1 Corinthians 13:2 |
| `credință OR nădejde` | Boolean | 222 | Matthew 8:10 |
| `dragoste AND NOT ură` | Boolean | 41 | John 13:35 |
| `("viața veșnică" OR mântuire) AND Dumnezeu` | Boolean | 17 | John 3:16 |
| `credință dragoste` | Words near each other, distance 5 | 5 | Galatians 5:6 |
| `viață veșnică. Căci Dumnezeu nu` | Phrase across verses | 1 passage | John 3:16–17 |
| `Dumnezu` | Approximate word | 1,091 | Matthew 1:23 |

In **All words**, each distinct term must occur within the same record. In **Part of a word**, searching `credin` also finds longer forms. Enable **Whole words only** when those fragments are unwanted. A quoted phrase preserves its word order, spaces and internal punctuation. In Boolean expressions, `NOT` binds before `AND` and `AND` before `OR`. Use parentheses for a different grouping. The asterisk belongs at the end of a word prefix.

A proximity distance counts intervening words in a window containing every requested word, in any order. Zero means adjacent. The range is 0–100. A phrase across verses must span consecutive native records in one chapter. The join uses a single space. Gaps, empty records, other books and other translations break the match.

Approximate mode accepts a single word of 3–64 characters. It allows one insertion, deletion or substitution and labels approximate matches separately. It also retains exact matches. Queries have a 200-character limit. The bounded Boolean parser accepts up to 32 operands and eight levels of nesting. If the expression is invalid, check paired quotes and parentheses before adding more conditions.

## References

| Try | What to expect |
| --- | --- |
| `Ioan 3:16` · `Ioan 3,16` · `John 3:16` · `Johannes 3,16` | The same coordinate in the selected edition |
| `Ioan 3:16-18` | Three verses in Biblia Liberă |
| `1 Corinteni 13` · `1 Corinthians 13:4-7` | A chapter or a four-verse range |
| `Geneza 1:1` · `Psalmul 23` · `Psalmi 23:1` | Choose an edition with those books, such as World English Bible |

Language aliases identify a book. They do not translate words in its text. A reference has no word occurrences. Where the source uses combined verse labels, the native record is kept intact.

## Other languages

These examples were run with the same spelling and case options as the first table. Counts reflect the token boundaries and the selected edition.

| Edition | Query | Mode | Verses | Occurrences |
| --- | --- | --- | ---: | ---: |
| World English Bible | `God so loved` | Exact phrase | 1 | 1 |
| Luther 1912 | `Wort` | All words | 638 | 658 |
| Tischendorf Greek (`grc-tisch`) | `θεος` | All words | 285 | 306 |
| Hebrew (`hbo`) | <bdi dir="rtl">אלהים</bdi> | All words | 623 | 666 |

The reader compares Unicode text locally. **Ignore diacritics** lets you search for `credinta`, `intelepciune`, `imparatia`, `vesnica`, `sfant`, `mantuirii` and `iubeste` without a Romanian keyboard. It also removes Greek accents and Hebrew combining marks during comparison. The displayed source retains its original marks. This option can merge distinct words. Try both settings when spelling matters.

Unicode case folding matches `Straße` with `Strasse`. For literal distinctions, use **Exact original spelling**, enable **Case sensitive** and leave historical variants off. **Include historical Romanian variants** explicitly pairs `ş` with `ș` and `ţ` with `ț`, plus the whole forms `sînt` with `sunt` and `pămînt` with `pământ`. It does not replace every `î` in a book.

[How to search](SCRIPTURE-SEARCH.md) · [Count occurrences](BIBLICAL-CONCORDANCE.md) · [Method and measurements](SEARCH-ENGINE-VERIFICATION.md)
