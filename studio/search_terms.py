"""Literal, position-aware Scripture queries. No user regular expressions or SQL."""
from __future__ import annotations

from collections import Counter, deque
from dataclasses import dataclass
import re
import unicodedata as ud

from free_bible_reader.reference import book_alias

# Python's re \w excludes combining marks. Keep them attached to the preceding
# letter for pointed Hebrew, Greek, and decomposed Latin (including in prefixes).
# A BMP-only class lets CPython use its compiled bitset instead of a linear
# search through thousands of characters for every letter in a book.
_MARKS = ''.join(chr(i) for i in range(65536) if ud.category(chr(i)).startswith('M'))
_ASTRAL = re.compile('[\U00010000-\U0010ffff]')
_MARK = re.compile('[' + _MARKS + ']+')
_CLUSTER = re.compile('[^' + _MARKS + '][' + _MARKS + ']*|[' + _MARKS + ']+')
_LETTER = r'[\w' + _MARKS + ']'
_WORD = re.compile(_LETTER + '+')
_HISTORIC = re.compile(r'\b(sînt|pămînt)\b', re.IGNORECASE)
_VARIANTS = str.maketrans('ŞşŢţ', 'ȘșȚț')
_REF = re.compile(r'(.+?)(?:\s+|\.)(\d{1,5})(?:\s*[:,.]\s*(\d{1,5})(?:\s*[-–—]\s*(\d{1,5}))?)?')
_TOKEN = re.compile(r'"[^"]*"|[()]|[^\s()"]+')
MODES = ('auto', 'words', 'phrase', 'prefix', 'partial', 'boolean', 'reference',
         'proximity', 'across', 'fuzzy')


def _historic(match):
    word = match[0]
    new = 'u' if word.casefold() == 'sînt' else 'â'
    return word.replace('î', new).replace('Î', new.upper())


def fold(text, diacritics='exact', case_sensitive=False, historical=False):
    """Preserve the source. Apply only the explicitly selected comparison rules."""
    value = ud.normalize('NFC', text)
    if historical:
        value = _HISTORIC.sub(_historic, value.translate(_VARIANTS))
    if not case_sensitive:
        value = value.casefold()
    if diacritics == 'folded' and not value.isascii():
        value = _MARK.sub('', ud.normalize('NFD', value))
        if _ASTRAL.search(value):
            value = ''.join(c for c in value if not ud.category(c).startswith('M'))
    return value


def utf16_ranges(source, normalized, spans, normalize):
    """Turn comparison offsets into DOM UTF-16 offsets, retaining combining marks."""
    if not spans:
        return []
    if len(source) == len(normalized) and not _ASTRAL.search(source) and not _MARK.search(source):
        return [list(s) for s in spans]
    # Historical variants only substitute a single code point. Determine widths
    # per original cluster so even a match inside the expansion of ß selects ß.
    mapping = []
    offset = 0
    for m in _CLUSTER.finditer(source):
        unit = m[0]
        end = offset + len(unit.encode('utf-16-le')) // 2
        mapping.extend([(offset, end)] * len(normalize(unit)))
        offset = end
    if len(mapping) != len(normalized):
        # Canonical composition can join several adjacent starters (Jamo).
        # Extend such runs until normalizing separate units agrees again.
        mapping.clear()
        offset = 0
        for m in re.finditer(r'[\u1100-\u11ff]+|' + _CLUSTER.pattern, source):
            end = offset + len(m[0].encode('utf-16-le')) // 2
            mapping.extend([(offset, end)] * len(normalize(m[0])))
            offset = end
    return [[mapping[a][0], mapping[b-1][1]] for a, b in spans if 0 <= a < b <= len(mapping)]


def reference(value, native_names=None):
    """Resolve a coordinate, leaving coverage and numbering to each edition."""
    found = _REF.fullmatch(value)
    if not found:
        return None
    name, chapter, start, end = found.groups()
    book = book_alias(name) or (native_names or {}).get(fold(name, 'folded'))
    if not book:
        return None
    if end and int(start) > int(end):
        raise ValueError('INVALID_REFERENCE_RANGE')
    return book, int(chapter), int(start) if start else None, int(end or start) if start else None


def _literal(needle, whole, prefix=False):
    if not needle or not needle.strip():
        raise ValueError('INVALID_SEARCH')
    return re.compile((r'(?<!' + _LETTER + ')' if whole else '') + re.escape(needle) +
                      (_LETTER + '*' if prefix else '') +
                      (r'(?!' + _LETTER + ')' if whole else ''))


def _one_edit(a, b):
    if abs(len(a) - len(b)) > 1:
        return False
    if len(a) < len(b):
        a, b = b, a
    for i, char in enumerate(b):
        if a[i] != char:
            return a[i+1:] == b[i + int(len(a) == len(b)):]
    return True


def _near(text, wanted, gap):
    """Any order, at most gap intervening tokens in the minimal covering window."""
    window = deque()
    have = Counter()
    missing = wanted.total()
    width = missing + gap
    hits = set()
    for pos, match in enumerate(_WORD.finditer(text)):
        token = match[0]
        if token not in wanted:
            continue
        window.append((pos, token, match.span()))
        have[token] += 1
        if have[token] <= wanted[token]:
            missing -= 1
        while window and (pos - window[0][0] >= width or have[window[0][1]] > wanted[window[0][1]]):
            _, removed, _ = window.popleft()
            have[removed] -= 1
            if have[removed] < wanted[removed]:
                missing += 1
        if not missing:
            hits.update(span for _, _, span in window)
    return sorted(hits) or None


def _boolean(query, normalize, whole):
    tokens = _TOKEN.findall(query)
    if not tokens or len(tokens) > 64 or query.count('"') % 2:
        raise ValueError('INVALID_BOOLEAN_QUERY')
    pos = 0
    count = 0

    def peek():
        return tokens[pos] if pos < len(tokens) else None

    def atom(depth):
        nonlocal pos, count
        if depth > 8:
            raise ValueError('BOOLEAN_NESTING_LIMIT')
        token = peek()
        if token in (None, 'AND', 'OR', ')'):
            raise ValueError('INVALID_BOOLEAN_QUERY')
        pos += 1
        if token == 'NOT':
            return 'not', atom(depth+1)
        if token == '(':
            group = expression(depth+1)
            if peek() != ')':
                raise ValueError('INVALID_BOOLEAN_QUERY')
            pos += 1
            return group
        count += 1
        if count > 32:
            raise ValueError('SEARCH_TERM_LIMIT')
        if token.startswith('"'):
            phrase = normalize(token[1:-1])
            return 'term', _literal(phrase, whole), phrase, whole, False
        prefix = token.endswith('*')
        word = token[:-1] if prefix else token
        if not word or '*' in word or not _WORD.search(word):
            raise ValueError('INVALID_BOOLEAN_QUERY')
        term = normalize(word)
        return 'term', _literal(term, True, prefix), term, True, prefix

    def conjunction(depth):
        nonlocal pos
        node = atom(depth)
        while peek() not in (None, ')', 'OR'):
            if peek() == 'AND':
                pos += 1
            node = 'and', node, atom(depth)
        return node

    def expression(depth):
        nonlocal pos
        node = conjunction(depth)
        while peek() == 'OR':
            pos += 1
            node = 'or', node, conjunction(depth)
        return node

    tree = expression(0)
    if peek() is not None:
        raise ValueError('INVALID_BOOLEAN_QUERY')
    return tree


def _necessary(node, fts):
    """A positive, possibly weaker condition. Never negate an approximate filter."""
    tag = node[0]
    if tag == 'not':
        return None
    if tag == 'term':
        term, whole, prefix = node[2:]
        value = fold(term, 'folded')
        if not value:
            return None
        if fts:
            if not whole or not value.isalnum():
                return None
            return ('"' + value + '"' + ('*' if prefix else ''), [])
        return 'instr(value, ?)', [value]
    left = _necessary(node[1], fts)
    right = _necessary(node[2], fts)
    if not left or not right:
        # Either positive conjunct is required. Both branches of a union must
        # be representable or the filter could lose legitimate results.
        return (left or right) if tag == 'and' else None
    op = ' AND ' if tag == 'and' else ' OR '
    return '(' + left[0] + op + right[0] + ')', left[1] + right[1]


def _evaluate(node, text):
    # None means false. An empty set is a valid negative match, with no hits.
    tag = node[0]
    if tag == 'term':
        return {match.span() for match in node[1].finditer(text)} or None
    left = _evaluate(node[1], text)
    if tag == 'not':
        return set() if left is None else None
    if tag == 'and' and left is None:
        return None
    right = _evaluate(node[2], text)
    if tag == 'and' and right is None:
        return None
    return None if left is right is None else (left or set()) | (right or set())


@dataclass(frozen=True)
class Policy:
    diacritics: str = 'exact'
    case_sensitive: bool = False
    historical: bool = False
    whole: bool = False

    def __post_init__(self):
        if self.diacritics not in ('exact', 'folded'):
            raise ValueError('INVALID_DIACRITICS_POLICY')
        if not all(type(v) is bool for v in (self.case_sensitive, self.historical, self.whole)):
            raise ValueError('INVALID_SEARCH_POLICY')

    def __call__(self, value):
        return fold(value, self.diacritics, self.case_sensitive, self.historical)


class Query:
    """A compiled query. The index is only an accelerator for safe candidates."""

    def __init__(self, value, mode, policy, distance=5, native_names=None):
        if mode not in MODES:
            raise ValueError('INVALID_SEARCH_MODE')
        if not isinstance(value, str) or not 1 <= len(value.strip()) <= 200 or '\0' in value:
            raise ValueError('INVALID_SEARCH')
        if type(distance) is not int or not 0 <= distance <= 100:
            raise ValueError('INVALID_DISTANCE')
        value = value.strip()
        self.policy = policy
        self.coordinate = reference(value, native_names) if mode in ('auto', 'reference') else None
        self.distance = distance
        self.terms = []
        self.phrase = ''
        self.patterns = []
        if mode == 'auto':
            if self.coordinate:
                mode = 'reference'
            elif re.fullmatch(r'"[^"]+"', value):
                mode = 'phrase'
            elif re.search(r'\b(?:AND|OR|NOT)\b|["()]', value):
                mode = 'boolean'
            elif '*' in value:
                mode = 'boolean'
            else:
                mode = 'words'
        self.mode = mode
        if mode == 'reference':
            if not self.coordinate:
                raise ValueError('INVALID_REFERENCE')
        elif mode == 'boolean':
            self.tree = _boolean(value, policy, policy.whole)
        elif mode in ('phrase', 'across'):
            if value.startswith('"') and value.endswith('"'):
                value = value[1:-1]
            self.phrase = policy(value)
            self.patterns = [_literal(self.phrase, policy.whole)]
        else:
            self.terms = _WORD.findall(policy(value))
            if not 1 <= len(self.terms) <= 32:
                raise ValueError('INVALID_SEARCH')
            if mode == 'proximity':
                if len(self.terms) < 2:
                    raise ValueError('PROXIMITY_NEEDS_WORDS')
                self.wanted = Counter(self.terms)
            elif mode == 'fuzzy':
                if len(self.terms) != 1 or not 3 <= len(self.terms[0]) <= 64:
                    raise ValueError('FUZZY_ONE_WORD')
            else:
                self.patterns = [_literal(t, policy.whole or mode != 'partial', mode == 'prefix')
                                 for t in dict.fromkeys(self.terms)]

    def match(self, text):
        """Return unique contributing spans in normalized text or None."""
        if self.mode == 'boolean':
            found = _evaluate(self.tree, text)
            return sorted(found) if found is not None else None
        if self.mode == 'proximity':
            return _near(text, self.wanted, self.distance)
        if self.mode == 'fuzzy':
            return [m.span() for m in _WORD.finditer(text) if _one_edit(m[0], self.terms[0])] or None
        if self.mode == 'reference':
            return []
        # The fast literal guard keeps the portable, unindexed path usable.
        if self.phrase and self.phrase not in text:
            return None
        if self.terms and self.terms[0] not in text:
            return None
        spans = set()
        for pattern in self.patterns:
            found = {m.span() for m in pattern.finditer(text)}
            if not found:
                return None
            spans.update(found)
        return sorted(spans)

    def candidates(self, fts):
        """A conservative superset, checked again against the original text."""
        if (self.policy.historical or self.policy.case_sensitive or
                self.mode in ('across', 'reference')):
            return None
        if self.mode == 'boolean':
            if fts and (condition := _necessary(self.tree, True)):
                return 'SELECT rowid FROM tokens WHERE tokens MATCH ?', [condition[0]]
            if condition := _necessary(self.tree, False):
                return 'SELECT rowid FROM normalized WHERE ' + condition[0], condition[1]
            return None
        if self.mode == 'fuzzy':
            # One insertion, removal or substitution leaves at least one of
            # two disjoint halves intact. Test the original word afterwards.
            term = self.terms[0]
            cut = len(term) // 2
            halves = [fold(s, 'folded') for s in (term[:cut], term[cut:])]
            if all(halves):
                return ('SELECT rowid FROM normalized WHERE instr(value, ?) OR instr(value, ?)', halves)
            return None
        if self.phrase:
            needle = fold(self.phrase, 'folded')
            return ('SELECT rowid FROM normalized WHERE instr(value, ?)', [needle]) if needle else None
        terms = [fold(term, 'folded') for term in self.terms]
        if not all(terms):
            return None
        if fts and self.mode != 'partial' and all(t.isalnum() for t in terms):
            suffix = '*' if self.mode == 'prefix' else ''
            match = ' AND '.join('"' + t + '"' + suffix for t in terms)
            return 'SELECT rowid FROM tokens WHERE tokens MATCH ?', [match]
        return 'SELECT rowid FROM normalized WHERE instr(value, ?)', [max(terms, key=len)]
