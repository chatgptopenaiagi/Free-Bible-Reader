# Research sources and redistribution

The visual and aggregate databases contain directed cross-reference assertions with numerical book, chapter and verse positions. The phrase database contains BSB text, scalar offsets, and attributed cross-reference groups. The parser seed holds reference metadata. [Database and archive hashes](../data/research-release.json)

## Visual graph

The snapshot preserves 344,799 original OpenBible rows with vote counts, ranges, byte hashes and remaps. The visualization source code is MIT. OpenBible attributes its cross-reference data under CC BY 4.0. The archive path in the source metadata is repository-relative. [Upstream source at 23bf090](https://github.com/trekhleb/bible-cross-references/tree/23bf0908858c949e519abe7a4ce7f4492f5fb3ba) · [OpenBible dataset](https://www.openbible.info/labs/cross-references/) · [MIT notice](research-visual-MIT.txt)

## Aggregate graph

The snapshot preserves 730,514 OpenBible and SoulLiberty source assertions. NEUU declares CC BY 4.0 for its consolidation. The historical Treasury of Scripture Knowledge is public domain. The SoulLiberty source distribution includes a GPL 2 notice for its electronic source, code and curation. The snapshot retains directed source and target coordinates, original record locators and vote availability. [NEUU at 8aa0128](https://github.com/neuu-org/bible-crossrefs-dataset/tree/8aa012820f5881a787e87d71005a22f52844c4fb) · [SoulLiberty notice](research-tsk-source-GPL2.txt)

## BSB phrase index

The CrossReferences project credits its cross-reference data under CC BY 4.0. The Berean publisher dedicated its Bible text under CC0. The index contains 31,102 native BSB verse positions, including 16 empty source positions, 63,663 BSB phrase anchors and 305,906 ordered reference groups. Each anchor's raw JSON is reconstructed from the BSB phrase, numerical source ID, sort order and target IDs. Each native verse retains its BSB fragments. Original source-file hashes identify upstream inputs. The release manifest supplies the hashes of these SQLite projections. [CrossReferences at a80ab3d](https://github.com/CrossReferences-org/bible-cross-references/tree/a80ab3d8bcc4ed53c86bae2e2a5ef183b9316653) · [Berean publisher terms](https://berean.bible/terms.htm) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

Full KJV, Afrikaans AOV, and French S21 text and phrases are excluded from this distribution. The Afrikaans publisher identifies its protected 1933/1953 edition. Rights in the Authorized Version in the UK are administered by the Crown's patentee. The separate public coordinate profile uses the numerical 66-book versification. It supports graph lookups under the identifiers `coordinates:KJV66`, `eng-kjv` and `crossreferences:KJV`. Native phrase searches use `crossreferences:BSB`. [Afrikaans publisher](https://biblesociety.co.za/index/copyright-and-permissions/) · [UK rights notice](https://www.cambridge.org/sites/default/files/media/documents/Sample%20Text%20Pages.pdf)

## Parser and restoration

The parser uses version 4.0.0 of the MIT-licensed Bible Passage Reference Parser at its pinned source commit. The seed contains book metadata and coordinates. The personal resolution, test case, range and private-edition mapping tables are empty. [Parser at 15c9f09](https://github.com/openbibleinfo/Bible-Passage-Reference-Parser/tree/15c9f0993267014d9d3aa81256b9ff5565e58856) · [Parser licence](research-parser-MIT.txt)

Source checkouts include the small reference seed. To restore the larger research databases, obtain the archive named in the release manifest. Run `python engines/fetch_research_assets.py --release-zip PATH --sha256 HASH` with that manifest's SHA-256. The helper validates the archive and each database against its pin. Run `python tools/verify_research_content.py` to check the native text, raw anchor JSON, source fragments, coordinate records and database integrity. [Research release manifest](../data/research-release.json)
