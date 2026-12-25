"""Deterministic normalisation and benchmark rules for menu prices (plan §5.2 step 6, §5.3, §5.4).

Plain code, no model: item names, portions, currency and the numbers behind every comparison.
The same thresholds are used in the frontend (src/utils/priceRules.js) so both sides agree.
"""
from __future__ import annotations

import re
import unicodedata
from statistics import median

# A benchmark needs at least this many comparable prices; below ESTABLISHED it is only "indicative".
MIN_SAMPLES = 3
ESTABLISHED_SAMPLES = 10
# Fair upper limit = min(dearest price, 1.5 × median): one luxury hotel must not make everything look fair.
FAIR_MAX_MEDIAN_FACTOR = 1.5

# Words that describe the order, not the dish.
NOISE_WORDS = {"spicy", "medium", "mild", "regular", "extra", "special", "combo", "new", "the", "with", "and", "of", "style"}
# Portion words and sizes: two prices are only comparable when their portions agree.
PORTION_WORDS = {"half": "half", "full": "full", "small": "small", "large": "large", "regular": "regular", "medium": "medium", "single": "single", "double": "double", "family": "family", "jumbo": "jumbo"}
_PORTION_SIZE = re.compile(r"\(?\b(\d+(?:\.\d+)?)\s*(pcs?|pieces?|ml|l|ltr|litre|g|gm|grams?|kg|inch|in|\")\b\.?\)?", re.I)
_UNIT = {"pc": "pcs", "pcs": "pcs", "piece": "pcs", "pieces": "pcs", "ml": "ml", "l": "l", "ltr": "l", "litre": "l", "g": "g", "gm": "g", "gram": "g", "grams": "g", "kg": "kg", "inch": "inch", "in": "inch", '"': "inch"}

CURRENCY_SYMBOLS = {"₹": "INR", "rs": "INR", "rs.": "INR", "inr": "INR", "$": "USD", "usd": "USD", "€": "EUR", "eur": "EUR"}

CATEGORY_KEYWORDS = [
    ("beverage", ("coffee", "tea", "juice", "lassi", "shake", "milkshake", "soda", "lime", "mojito", "water", "smoothie", "cola")),
    ("dessert", ("ice cream", "gelato", "halwa", "brownie", "cake", "kulfi", "payasam", "waffle", "pastry", "gulab")),
    ("rice", ("biryani", "pulao", "fried rice", "jeera rice", "curd rice", "meals", "thali")),
    ("bread", ("naan", "roti", "chapati", "parotta", "paratha", "kulcha", "dosa", "idli", "uttapam", "appam")),
    ("snack", ("65", "fries", "wedges", "manchurian", "pakoda", "bajji", "samosa", "roll", "shawarma", "sandwich", "burger")),
    ("main", ("curry", "masala", "gravy", "paneer", "chicken", "mutton", "fish", "prawn", "egg", "dal", "noodles", "pasta", "pizza")),
]


def clean_text(s: str, limit: int = 120) -> str:
    """Strip control characters and collapse spaces; untrusted text never carries markup or newlines."""
    s = unicodedata.normalize("NFKC", str(s or ""))
    s = "".join(ch for ch in s if unicodedata.category(ch)[0] != "C")
    return re.sub(r"\s+", " ", s).strip()[:limit]


def portion_of(name: str) -> str:
    """'Chapati Tub (6 pcs)' → '6 pcs'; 'Chicken Biryani Half' → 'half'; '' when not stated."""
    n = clean_text(name).lower()
    m = _PORTION_SIZE.search(n)
    if m:
        qty = m.group(1).rstrip("0").rstrip(".") if "." in m.group(1) else m.group(1)
        return f"{qty} {_UNIT.get(m.group(2).lower().rstrip('.'), m.group(2).lower())}"
    for w in re.findall(r"[a-z]+", n):
        if w in PORTION_WORDS:
            return PORTION_WORDS[w]
    return ""


def normalize_item_name(name: str) -> str:
    """Lower-case dish name without portion, accents, punctuation or order words. 'Gobi-65 (Half)' → 'gobi 65'."""
    n = unicodedata.normalize("NFKD", clean_text(name)).encode("ascii", "ignore").decode().lower()
    n = _PORTION_SIZE.sub(" ", n)
    n = re.sub(r"\([^)]*\)", " ", n)
    words = [w for w in re.findall(r"[a-z0-9]+", n) if w not in NOISE_WORDS and w not in PORTION_WORDS]
    return " ".join(words)


def category_of(name: str, given: str | None = None) -> str:
    n = normalize_item_name(name)
    for cat, keys in CATEGORY_KEYWORDS:
        if any(re.search(rf"\b{re.escape(k)}\b", n) for k in keys):
            return cat
    return clean_text(given or "", 40).lower() or "other"


def parse_currency(value) -> str:
    v = clean_text(value or "INR", 8).lower()
    return CURRENCY_SYMBOLS.get(v, v.upper() if re.fullmatch(r"[a-z]{3}", v) else "INR")


def family_match(query: str, name: str) -> bool:
    """Every word of the query appears as a whole word in the name ('biryani' ⊂ 'chicken biryani', not 'dosa' ⊂ 'masaladosa')."""
    q = normalize_item_name(query).split()
    n = set(normalize_item_name(name).split())
    return bool(q) and all(w in n for w in q)


def stats(prices: list[float]) -> dict:
    """Range, median and the fair upper limit for a list of comparable prices."""
    p = sorted(float(x) for x in prices if isinstance(x, (int, float)) and x > 0)
    if not p:
        return {"sample_count": 0, "min": None, "median": None, "max": None, "fair_max": None, "sufficient": False, "indicative": True}
    med = float(median(p))
    return {
        "sample_count": len(p),
        "min": p[0],
        "median": med,
        "max": p[-1],
        "fair_max": max(p[0], min(p[-1], round(med * FAIR_MAX_MEDIAN_FACTOR, 2))),
        "sufficient": len(p) >= MIN_SAMPLES,
        "indicative": len(p) < ESTABLISHED_SAMPLES,
    }
