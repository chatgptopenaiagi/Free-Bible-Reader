"""Independent fixtures for the FBR Scripture Search Engine and derived indexes."""
from contextlib import closing
import hashlib
import json
import os
from pathlib import Path
import re
import tempfile
import threading
import unicodedata as ud
import unittest
from unittest.mock import patch

from studio import library, search, search_index, workspace

TEXT = [
    ('John', '3', '1', 'Dumnezeu, Dumnezeu! Credință şi dragoste.'),
    ('John', '3', '2', 'Credința, nădejdea și dragostea.'),
    ('John', '3', '3', 'Înțelepciune. Împărăția lui Dumnezeu. Dumnezeu iubește.'),
    ('John', '3', '4', 'Credință și ură.'),
    ('John', '3', '5', 'Și lumina luminează în'),
    ('John', '3', '6', 'întuneric și'),
    ('John', '3', '7', 'în singurătate.'),
    ('John', '3', '9', 'nu este vecin.'),
    ('John', '3', '10-11', 'Strasse Straße. σῶμα οἶκος. שָׁלוֹם. Слово.'),
    ('John', '3', '12', 'Pămînt, pământ, sînt, sunt, suntet. ŞŢ șț.'),
    ('John', '3', '13', '🙂 I\u0302nțelepciune și o floare.'),
    ('John', '3', '14', 'mântuire și viața veșnică, Dumnezeu.'),
    ('John', '4', '1', 'primul verset'),
    ('Acts', '1', '1', 'altă carte'),
]


class ScriptureSearch(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        env = patch.dict(os.environ, {'FBR_STUDIO_DIR': tmp.name})
        env.start()
        self.addCleanup(env.stop)
        self.root = Path(tmp.name)
        with closing(library.connect(True)) as db, db:
            db.execute("INSERT INTO Edition VALUES('tiny','Fixture','ro','test','test','{}','ready')")
            for i, b in enumerate(('John', 'Acts')):
                db.execute("INSERT INTO Book VALUES('tiny',?,?,?,?)", (b, b, i, '[1,3,4]'))
            for i, (book, chapter, verse, text) in enumerate(TEXT):
                db.execute("INSERT INTO Verse VALUES(?,?,?,?,?,?,?,?,?,?)",
                           (i+1, 'tiny', book, chapter, verse, text, hashlib.sha256(text.encode()).hexdigest(),
                            str(i), i, '{}'))

    def find(self, value, mode='auto', **kw):
        return search.search(value, 'tiny', mode=mode, **kw)

    def test_exact_counts_and_native_order(self):
        r = self.find('dumnezeu')
        self.assertEqual((r['total'], r['stats']['occurrences']), (3, 5))
        self.assertEqual(r['stats']['by_chapter'], [['tiny', 'John', '3', 5]])
        self.assertEqual(r['stats']['by_testament'], {'NT': 5})
        self.assertEqual([x['verse'] for x in r['results']], ['1', '3', '14'])
        self.assertEqual(len(r['results'][0]['highlights']), 2)
        self.assertEqual(self.find('dumnezeu', case_sensitive=True)['total'], 0)
        self.assertEqual(self.find('Dumnezeu', limit=1, offset=1)['results'][0]['verse'], '3')

    def test_diacritic_and_history_policies(self):
        for needle in ('credinta', 'intelepciune', 'imparatia', 'vesnica', 'iubeste'):
            self.assertTrue(self.find(needle, diacritics='folded')['total'], needle)
            self.assertFalse(self.find(needle)['total'])
        self.assertEqual(self.find('sunt')['stats']['occurrences'], 1)
        self.assertEqual(self.find('sunt', historical=True)['stats']['occurrences'], 2)
        self.assertEqual(self.find('pământ', historical=True)['stats']['occurrences'], 2)
        self.assertEqual(self.find('șț', historical=True)['stats']['occurrences'], 2)
        self.assertEqual(self.find('șț')['stats']['occurrences'], 1)

    def test_non_latin_and_original_offsets(self):
        for needle, expected in [('strasse', ['Strasse', 'Straße']), ('σωμα', ['σῶμα']),
                                 ('שלום', ['שָׁלוֹם']), ('слово', ['Слово']),
                                 ('intelepciune', ['Înțelepciune', 'I\u0302nțelepciune'])]:
            r = self.find(needle, diacritics='folded')
            hits = [v['text'].encode('utf-16-le')[2*a:2*b].decode('utf-16-le')
                    for v in r['results'] for a, b in v['highlights']]
            self.assertEqual(hits, expected)

    def test_modes(self):
        self.assertEqual(self.find('credin', 'partial')['total'], 3)
        self.assertEqual(self.find('credin', 'partial', whole=True)['total'], 0)
        self.assertEqual(self.find('iub*')['total'], 1)
        self.assertEqual(self.find('credință dragoste')['total'], 1)
        self.assertEqual(self.find('credință AND dragoste')['total'], 1)
        self.assertEqual(self.find('credință OR nădejdea')['total'], 3)
        self.assertEqual(self.find('dragoste AND NOT ură')['total'], 1)
        self.assertEqual(self.find('("viața veșnică" OR mântuire) AND Dumnezeu')['total'], 1)
        self.assertEqual(self.find('Dumnezeu', within='mântuire')['total'], 1)
        self.assertEqual(self.find('credință dragoste', 'proximity', distance=1)['total'], 1)
        self.assertEqual(self.find('credință dragoste', 'proximity', distance=0)['total'], 0)
        self.assertEqual(self.find('Dumnezeu Dumnezeu', 'proximity', distance=0)['total'], 2)
        self.assertTrue(self.find('Dumnezu', 'fuzzy')['results'][0]['approximate'])
        self.assertFalse(self.find('Dumnezeu', 'fuzzy')['results'][0]['approximate'])

    def test_incomplete_canon_native_labels_and_scopes(self):
        self.assertEqual(self.find('Geneza 1:1')['total'], 0)
        self.assertEqual(self.find('Ioan 3:11')['results'][0]['label'], '10-11')
        self.assertEqual(self.find('Dumnezeu', current={'book':'John','chapter':3,'verse':1})['total'], 1)
        self.assertEqual(self.find('Dumnezeu', verse_from=3, verse_to=7)['total'], 1)
        self.assertEqual(self.find('Dumnezeu', chapter_from=4)['total'], 0)
        self.assertEqual(self.find('Dumnezeu', testament='OT')['scope'], [])
        self.assertEqual(self.find('Dumnezeu', books=['Acts'])['total'], 0)
        self.assertEqual(self.find('Dumnezeu', language='de')['total'], 0)
        for marks in ['bookmarks', 'highlights']:
            self.assertEqual(self.find('Dumnezeu', marks=marks)['total'], 0)
            workspace.create_item(marks, {'source':dict(edition_id='tiny', book='John', chapter=3, verse_start=3)})
            self.assertEqual(self.find('Dumnezeu', marks=marks)['total'], 1)

    def test_multilingual_reference_aliases(self):
        for value in ('Ioan 3:1', 'Ioan 3,1', 'John 3:1', 'Johannes 3,1'):
            self.assertEqual(self.find(value)['results'][0]['reference'], 'John.3.1')
        self.assertEqual(self.find('Ioan 3:1-3')['total'], 3)
        for query, label in [('Psalmul 23','Ps.23.1'), ('Psalmi 23:1','Ps.23.1'),
                             ('1 Corinthians 13:4-7','1Cor.13.4'), ('1 Corinteni 13','1Cor.13.1')]:
            self.assertEqual(search.search(query, mode='reference')['results'][0]['reference'], label)

    def test_adjacent_phrases_and_gaps(self):
        r = self.find('în întuneric și în', 'across')
        self.assertEqual((r['stats']['verses'], r['stats']['occurrences']), (3, 1))
        self.assertEqual(r['results'][0]['end_reference'], 'John.3.7')
        self.assertEqual(len(r['results'][0]['passages']), 3)
        for impossible in ['singurătate. nu', 'Dumnezeu. primul', 'verset altă', 'în singurătate']:
            self.assertEqual(self.find(impossible, 'across')['total'], 0)

    def test_invalid_queries(self):
        for q in ['', ' ', 'x'*201, '\0', None, 'AND', 'word AND', 'a OR )', '(', 'x NOT',
                  'x * y', '""', '"missing', 'Ioan 3:18-1', '('*10+'a'+')'*10]:
            with self.subTest(q=q), self.assertRaises(ValueError):
                self.find(q)
        for kw in [dict(distance=-1), dict(limit=True), dict(verse_from=4, verse_to=3),
                   dict(case_sensitive='false'), dict(historical=1), dict(offset=-1)]:
            with self.assertRaises(ValueError):
                self.find('word', **kw)

    def test_exhaustive_oracle_with_fts_and_fallback(self):
        def independent(s):
            return ''.join(ch for ch in ud.normalize('NFD', s.lower().replace('ß', 'ss'))
                           if not ud.combining(ch))
        before = hashlib.sha256(library.library_path().read_bytes()).digest()
        for fts in (True, False):
            index = search_index.manage('rebuild', 'tiny', enable_fts=fts)['indexes'][0]
            self.assertEqual(index['status'], 'READY')
            for terms, mode in [('Dumnezeu', 'words'), ('credinta', 'words'), ('strasse', 'words'),
                                ('שלום', 'words'), ('σωμα', 'words'), ('iub', 'prefix'),
                                ('credin', 'partial'), ('IMPARATIA LUI DUMNEZEU', 'phrase')]:
                needle = re.escape(independent(terms))
                regex = re.compile({'words': r'\b'+needle+r'\b', 'prefix':r'\b'+needle+r'\w*'}.get(mode, needle))
                oracle = [(str(i), len(regex.findall(independent(row[-1])))) for i, row in enumerate(TEXT)
                          if regex.search(independent(row[-1]))]
                result = self.find(terms, mode, diacritics='folded')
                self.assertEqual([(r['source_record_id'], r['occurrences']) for r in result['results']], oracle)
                self.assertEqual(result['results'], self.find(terms, mode, diacritics='folded', use_index=False)['results'])
                self.assertNotEqual(result['methods']['tiny'], 'scan')
        self.assertEqual(before, hashlib.sha256(library.library_path().read_bytes()).digest())

    def test_boolean_and_typo_candidates_never_lose_original_matches(self):
        queries = ['credință AND dragoste', 'credință OR nădejde', 'dragoste AND NOT ură',
                   '("viața veșnică" OR mântuire) AND Dumnezeu', 'cred* OR iub*',
                   '("Împărăția lui" AND Dumnezeu) OR "viața veșnică"',
                   '(NOT sunt OR mântuire) AND Dumnezeu', 'Dumnezeu OR NOT sunt',
                   'NOT (altă OR Dumnezeu)', 'NOT NOT Dumnezeu']
        typos = ['umnezeu', 'Dumnzeu', 'Dumneze', 'Dumnezee', 'DumnezeaU', 'Întuneric',
                 'Dumnezeuu', 'Čredință', 'Straße', 'împaratia', 'שָׁלם']
        for fts in (True, False):
            search_index.manage('rebuild', 'tiny', enable_fts=fts)
            for spelling in ('exact', 'folded'):
                for mode, terms in [('boolean', queries), ('fuzzy', typos)]:
                    for q in terms:
                        with self.subTest(fts=fts, spelling=spelling, mode=mode, q=q):
                            a = self.find(q, mode, diacritics=spelling)
                            b = self.find(q, mode, diacritics=spelling, use_index=False)
                            self.assertEqual((a['results'], a['stats']), (b['results'], b['stats']))
                            if 'NOT' not in q:
                                self.assertNotEqual(a['methods']['tiny'], 'scan')

    def test_index_corruption_cancellation_incremental_update_and_recovery(self):
        def action(name):
            return search_index.manage(name, 'tiny')['indexes'][0]
        self.assertEqual(action('build')['changed'], len(TEXT))
        self.assertEqual(action('build')['changed'], 0)
        target = next((self.root/'search-index').glob('*.sqlite'))
        event = threading.Event()
        event.set()
        self.assertEqual(search_index.manage('rebuild','tiny',event=event)['status'], 'CANCELLED')
        self.assertEqual(self.find('love', cancel_event=event)['status'], 'CANCELLED')
        self.assertEqual(action('verify')['status'], 'READY')
        target.write_bytes(b'broken')
        self.assertEqual(action('verify')['status'], 'CORRUPT')
        self.assertEqual(self.find('Dumnezeu')['total'], 3)
        target.with_suffix('.building').write_bytes(b'interrupted')
        self.assertEqual(action('build')['status'], 'READY')
        with closing(library.connect(True)) as db, db:
            db.execute("UPDATE Verse SET text='revised' WHERE id=1")
        self.assertEqual(action('status')['status'], 'STALE')
        self.assertEqual(self.find('revised')['total'], 1)
        self.assertEqual(action('build')['changed'], 1)
        self.assertEqual(self.find('revised')['total'], 1)
        self.assertEqual(action('remove')['status'], 'MISSING')
        self.assertFalse(target.exists())

    def test_restricted_index_is_not_created_and_rights_propagate(self):
        with closing(library.connect(True)) as db, db:
            db.execute('UPDATE Edition SET metadata_json=?', (json.dumps({'export_allowed':False}),))
        self.assertEqual(search_index.manage('build','tiny')['indexes'][0]['status'], 'SCAN_ONLY')
        self.assertFalse(list((self.root/'search-index').glob('*.sqlite')))
        self.assertFalse(self.find('Dumnezeu')['results'][0]['export_allowed'])
