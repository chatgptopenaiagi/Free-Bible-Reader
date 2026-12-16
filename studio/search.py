"""FBR Scripture Search Engine. Read-only, deterministic and edition-native."""
from __future__ import annotations

from collections import Counter, deque
from contextlib import closing
import re
import sqlite3
import time

from . import library, scripture, search_index
from .search_terms import Policy, Query, fold, utf16_ranges

_LABEL = re.compile(r'(\d{1,8})(?:[-–](\d{1,8}))?')
_OPTIONS = ('query', 'mode', 'edition', 'books', 'testament', 'language', 'limit', 'offset',
            'diacritics', 'historical', 'case_sensitive', 'whole', 'distance', 'within',
            'chapter_from', 'chapter_to', 'verse_from', 'verse_to', 'marks', 'current')


def request_options(payload):
    return {key: payload[key] for key in _OPTIONS if key in payload}


def matcher(query, mode='words', diacritics='exact'):
    """Compatibility for callers supplying already folded text."""
    compiled = Query(query, mode, Policy(diacritics))
    return lambda text: compiled.match(text) is not None


def _bounds(first, last):
    for n in (first, last):
        if n is not None and (type(n) is not int or not 0 <= n <= 99999):
            raise ValueError('INVALID_SEARCH_RANGE')
    if first is not None and last is not None and last < first:
        raise ValueError('INVALID_SEARCH_RANGE')
    return first, last


def _within_label(label, bounds):
    low, high = bounds
    if low is high is None:
        return True
    parts = _LABEL.fullmatch(str(label))
    if not parts:
        return False
    return ((low is None or int(parts[2] or parts[1]) >= low) and
            (high is None or int(parts[1]) <= high))


def _marked(marks):
    if not marks:
        return None
    if marks not in ('highlights', 'bookmarks'):
        raise ValueError('INVALID_MARK_SCOPE')
    from . import workspace
    found = set()
    offset = 0
    while True:
        page = workspace.list_items(marks, limit=200, offset=offset)
        for item in page['items']:
            blocks = item['blocks'] or [item.get('source')]
            for block in blocks:
                if block:
                    found.add(tuple(str(block.get(key)) for key in ('edition_id', 'book', 'chapter')) +
                              (str(block.get('label') or block.get('verse_start') or block.get('verse')),))
        offset += len(page['items'])
        if offset >= page['total'] or not page['items']:
            return found


def _cursor(db, edition, origin, selected, coordinate, current, compiled, index):
    with_order = any(r['name'] == 'sort_order' for r in db.execute('PRAGMA table_info(Verse)'))
    order = 'v.sort_order, v.rowid' if with_order else 'b.sort_order, v.chapter, v.verse'
    source_id = 'v.source_record_id' if origin == 'personal' else 'v.rowid'
    join = '' if with_order else ' JOIN Book b ON v.edition=b.edition AND v.book=b.id'
    sql = f'''SELECT v.book, v.chapter, v.verse, v.text, v.text_sha256, v.rowid AS local_row_id,
                     {source_id} AS source_record_id FROM Verse v{join} WHERE v.edition=?'''
    args = [edition]
    if selected is not None:
        sql += ' AND v.book IN (' + ','.join('?' for _ in selected) + ')'
        args.extend(selected)
    if coordinate:
        sql += ' AND v.chapter=?'
        args.append(str(coordinate[1]))
    for key in ('chapter', 'verse'):
        if current and key in current:
            sql += f' AND v.{key}=?'
            args.append(str(current[key]))
    if index:
        try:
            path, fts = index
            candidate = compiled.candidates(fts)
            if candidate:
                db.execute('ATTACH DATABASE ? AS derived', (path.resolve().as_uri() + '?mode=ro',))
                select, values = candidate
                filtered = sql + ' AND v.rowid IN (' + select + ') ORDER BY ' + order
                return db.execute(filtered, args + values), 'fts5' if 'MATCH' in select else 'normalized'
        except sqlite3.Error:
            # FTS availability can differ after a runtime upgrade.
            pass
    return db.execute(sql + ' ORDER BY ' + order, args), 'scan'


def _native(row):
    native = str(row['verse'])
    parts = _LABEL.fullmatch(native)
    return dict(row, reference=f"{row['book']}.{row['chapter']}.{native}", label=native,
                nativeVerseStart=int(parts[1]) if parts else None,
                nativeVerseEnd=int(parts[2] or parts[1]) if parts else None)


def _result(meta, names, records, compiled, original, normalized, spans):
    first = _native(records[0])
    last = _native(records[-1])
    ranges = utf16_ranges(original, normalized, spans, compiled.policy)
    item = dict(first, edition=meta['id'], edition_name=meta['name'], language=meta['language'],
                license=meta['license'], source=meta['source'], book_name=names[first['book']],
                export_allowed=meta['metadata']['export_allowed'], text=original,
                highlights=ranges, occurrences=len(spans), end_reference=last['reference'],
                approximate=False)
    if compiled.mode == 'fuzzy':
        item['approximate_ranges'] = [r for r, (a, b) in zip(ranges, spans)
                                      if normalized[a:b] != compiled.terms[0]]
        item['approximate'] = bool(item['approximate_ranges'])
    if len(records) > 1:
        item.update(passages=[_native(row) for row in records],
                    label=first['label'] + '–' + last['label'], nativeVerseEnd=last['nativeVerseEnd'])
        item.pop('text_sha256')  # hashes belong to the separate original records
    return item


def _adjacent(previous, current):
    if previous['book'] != current['book'] or previous['chapter'] != current['chapter']:
        return False
    a, b = (_LABEL.fullmatch(str(r['verse'])) for r in (previous, current))
    return bool(a and b and int(a[2] or a[1]) + 1 == int(b[1]))


def _crossings(window, row, normalized, compiled):
    """Match only phrases crossing each included boundary in one chapter."""
    if not normalized.strip() or (window and not _adjacent(window[-1][0], row)):
        window.clear()
    if not normalized.strip():
        return
    window.append((row, normalized.strip()))
    # Keep one starter plus at most a phrase worth of following text.
    while len(window) > 1 and sum(len(s) + 1 for _, s in list(window)[1:-1]) >= len(compiled.phrase):
        window.popleft()
    parts = list(window)
    for i in range(len(parts)-1):
        segment = parts[i:]
        text = ' '.join(s for _, s in segment)
        if compiled.phrase not in text:
            continue
        start = len(segment[0][1])
        end = len(text) - len(segment[-1][1])
        spans = [m.span() for m in compiled.patterns[0].finditer(text)
                 if m.start() < start and m.end() > end]
        if spans:
            records = [r for r, _ in segment]
            yield records, ' '.join(r['text'].strip() for r in records), text, spans


class Concordance:
    """Native counts, separated by edition even for identical coordinates."""

    def __init__(self):
        self.by_book = Counter()
        self.by_chapter = {}
        self.by_testament = Counter()
        self.by_translation = Counter()
        self.verses = self.occurrences = 0
        self.last = {}

    def add(self, edition, records, count):
        first = records[0]
        book = first['book']
        self.occurrences += count
        self.by_book[book] += count
        self.by_testament[scripture.testament(book)] += count
        self.by_translation[edition] += count
        key = (edition, book, str(first['chapter']))
        if key not in self.by_chapter:
            self.by_chapter[key] = [*key, 0]
        self.by_chapter[key][3] += count
        # Overlapping adjacent windows may refer to a verse twice.
        if self.last.get('key') != key:
            self.last = dict(key=key, seen=set())
        for record in records:
            if record['local_row_id'] not in self.last['seen']:
                self.verses += 1
                self.last['seen'].add(record['local_row_id'])

    def summary(self):
        return dict(verses=self.verses, occurrences=self.occurrences, chapters=len(self.by_chapter),
                    books=len(self.by_book), translations=len(self.by_translation),
                    by_book=dict(self.by_book), by_translation=dict(self.by_translation),
                    by_testament=dict(self.by_testament), by_chapter=list(self.by_chapter.values()))


def search(query, edition='web', books=None, testament='all', mode='words', diacritics='exact',
           limit=25, offset=0, cancel_event=None, timeout=25, max_scan_rows=1_000_000, book=None,
           *, historical=False, case_sensitive=False, whole=False, distance=5, within=None,
           chapter_from=None, chapter_to=None, verse_from=None, verse_to=None, marks=None,
           current=None, language=None, use_index=True, progress=None):
    if type(limit) is not int or not 1 <= limit <= 100 or type(offset) is not int or not 0 <= offset <= 10_000_000:
        raise ValueError('INVALID_PAGINATION')
    if testament not in ('all', 'OT', 'NT', 'DC', 'ot', 'nt', 'dc', 'other'):
        raise ValueError('INVALID_TESTAMENT')
    if type(timeout) not in (int, float) or not 0 < timeout <= 120:
        raise ValueError('INVALID_SEARCH_TIMEOUT')
    if type(max_scan_rows) is not int or not 1 <= max_scan_rows <= 10_000_000:
        raise ValueError('INVALID_SCAN_LIMIT')
    if book and books is None:
        books = [book]
    if isinstance(books, str):
        books = [books]
    if books is not None and (not isinstance(books, list) or len(books) > 200 or
                              any(not isinstance(b, str) or len(b) > 120 for b in books)):
        raise ValueError('INVALID_BOOK_SCOPE')
    if current is not None and (not isinstance(current, dict) or set(current) - {'book', 'chapter', 'verse'}
                                or any(type(v) not in (str, int) or len(str(v)) > 120 for v in current.values())):
        raise ValueError('INVALID_CURRENT_SCOPE')
    started = time.monotonic()
    wanted = search_index.editions(edition)
    if language:
        wanted = [item for item in wanted if item['language'] == language]
    policy = Policy(diacritics, case_sensitive, historical, whole)
    native = {}
    if mode in ('auto', 'reference') and isinstance(query, str) and len(query) <= 200 and re.search(r'\d$', query.strip()):
        for item in wanted:
            for b in library.catalog(item['id'])['books']:
                native.setdefault(fold(b['name'], 'folded'), b['id'])
    compiled = Query(query, mode, policy, distance, native)
    narrow = Query(within, 'auto', policy, distance, native) if within else None
    if narrow and narrow.coordinate:
        raise ValueError('WITHIN_REQUIRES_TEXT')
    chapters = _bounds(chapter_from, chapter_to)
    verses = _bounds(verse_from, verse_to)
    marked = _marked(marks)
    coord = compiled.coordinate
    stats = Concordance()
    rows, searched, methods = [], [], {}
    total = scanned = 0
    cancelled = truncated = False

    def stopped():
        nonlocal cancelled, truncated
        cancelled = cancel_event is not None and cancel_event.is_set()
        truncated = time.monotonic() - started > timeout
        return cancelled or truncated

    for meta in wanted:
        if stopped():
            break
        ed = meta['id']
        source, origin = library.locate(ed)
        window = deque()
        with closing(library.open_readonly(source)) as db:
            names = dict(db.execute('SELECT id,name FROM Book WHERE edition=? ORDER BY sort_order', (ed,)))
            selected = set(names) if books is None else set(names).intersection(books)
            if testament != 'all':
                selected = {b for b in selected if scripture.testament(b).lower() == testament.lower()}
            if current and 'book' in current:
                selected.intersection_update([current['book']])
            if coord:
                selected.intersection_update([coord[0]])
            if not selected:
                continue
            searched.append({'edition': ed, 'books': [b for b in names if b in selected]})
            if progress:
                progress(edition=ed, scanned_rows=scanned, matches=total)
            index = search_index.lookup(meta, source) if use_index and max_scan_rows >= 1_000_000 else None
            db.set_progress_handler(stopped, 10000)
            try:
                cursor, methods[ed] = _cursor(db, ed, origin, selected if len(selected) != len(names) else None,
                                              coord, current, compiled, index)
                for row in cursor:
                    if scanned % 128 == 0 and stopped():
                        break
                    if scanned >= max_scan_rows:
                        truncated = True
                        break
                    scanned += 1
                    if (not _within_label(row['chapter'], chapters) or not _within_label(row['verse'], verses)
                            or (coord and not _within_label(row['verse'], coord[2:]))
                            or (marked is not None and (ed, row['book'], str(row['chapter']), str(row['verse'])) not in marked)):
                        window.clear()
                        continue
                    text = row['text']
                    if not text or not text.strip():
                        window.clear()
                        continue
                    value = policy(text)
                    if compiled.mode == 'across':
                        hits = _crossings(window, row, value, compiled)
                    else:
                        spans = compiled.match(value)
                        if spans is None:
                            continue
                        hits = [([row], text, value, spans)]
                    for records, original, normalized, spans in hits:
                        if narrow and narrow.match(normalized) is None:
                            continue
                        if total >= offset and len(rows) < limit:
                            rows.append(_result(meta, names, records, compiled, original, normalized, spans))
                        stats.add(ed, records, len(spans))
                        total += 1
            except sqlite3.OperationalError:
                if not stopped():
                    raise
        if cancelled or truncated:
            break
    return dict(status='CANCELLED' if cancelled else 'PARTIAL' if truncated else 'VALID_RESULT' if total else 'NO_MATCH',
                edition=edition, query=query, mode=compiled.mode, diacritics=diacritics, testament=testament,
                books=books, total=total, total_exact=not (cancelled or truncated), limit=limit, offset=offset,
                results=rows, scanned_rows=scanned, elapsed_ms=round((time.monotonic()-started)*1000, 2),
                stats=stats.summary(), scope=searched, methods=methods, historical=historical,
                case_sensitive=case_sensitive, whole=whole, within=within,
                comparison_policy='Native order. Unicode NFC. Selected spelling and case rules. No translation or morphology.')
