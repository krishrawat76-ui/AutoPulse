"""The number check (spec 5I §0b): every number in an answer must be one the tools or the snapshot returned (or the
person wrote). Small models round, convert and occasionally invent; this catches the invention and lets the loop
regenerate once, then fall back to a template built from the data.

Allowed forms of a source number x: x itself; x rounded to 0 or 1 decimals; x*100 for a share in 0..1 (0.93 -> 93 %);
a range written "1,800–2,600" is two numbers. Thousands separators are understood; ordinals and words are ignored.
"""
import re

NUM = re.compile(r"(?<![\w.])-?\d{1,3}(?:,\d{3})+(?:\.\d+)?(?![\w])|(?<![\w.])-?\d+(?:\.\d+)?(?![\d])")
# numbers that are part of a name, not a reading: "OBD-II", "P0300", "1×", "2nd", "4WD", "5.5-8 kHz" is kept on purpose
SKIP_WORDS = re.compile(r"\b(?:P\d{4}\b|\d+(?:st|nd|rd|th)\b|\d+(?:\.\d+)?[x×](?!\w))", re.I)


def numbers_in(text):
    """Every number written in `text` as a float (thousands separators removed)."""
    clean = SKIP_WORDS.sub(" ", text or "")
    out = []
    for m in NUM.finditer(clean):
        try:
            out.append(float(m.group(0).replace(",", "")))
        except ValueError:
            pass
    return out


def _walk(obj, out):
    if isinstance(obj, bool) or obj is None:
        return
    if isinstance(obj, (int, float)):
        out.add(float(obj))
    elif isinstance(obj, str):
        out.update(numbers_in(obj))
    elif isinstance(obj, dict):
        for k, v in obj.items():
            _walk(v, out)
    elif isinstance(obj, (list, tuple, set)):
        for v in obj:
            _walk(v, out)


def allowed_numbers(*sources):
    """Every number the answer may use, from tool results, the snapshot and the question."""
    base = set()
    for s in sources:
        _walk(s, base)
    out = set()
    for x in base:
        out |= {x, round(x), round(x, 1), abs(x)}
        if 0 < abs(x) <= 1:
            out |= {round(100 * x), round(100 * x, 1)}
    return out


def matches(n, allowed):
    return any(abs(n - a) <= max(0.051, 0.005 * abs(a)) for a in allowed)


def unknown_numbers(text, allowed):
    """The numbers in `text` that no source supports (empty list: the answer passes)."""
    return [n for n in numbers_in(text) if not matches(n, allowed)]
