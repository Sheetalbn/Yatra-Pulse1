"""Menu collector for Puducherry (plan §5.1).

Before running it on a schedule, a person must check the source's terms of use allow this
(record the answer in SOURCE_TERMS below). The script itself:
  • reads robots.txt for every host and skips pages it disallows, honouring Crawl-delay;
  • identifies itself honestly (no browser disguise);
  • uses plain HTTP + HTML parsing (no Playwright: these pages do not need a browser);
  • records the source URL, collection time, location and usage rights on every row;
  • never overwrites the dataset with an empty or much smaller result.
"""
from collections import deque
from datetime import date, datetime, timezone
import json
import os
import re
import time
from urllib.parse import urlparse
from urllib.robotparser import RobotFileParser

from bs4 import BeautifulSoup
from fpdf import FPDF
import requests

OUTPUT_PDF_DIR = "puducherry_menu_pdfs"
OUTPUT_JSON_FILE = "puducherry_city_menus.json"
MAX_SHOPS = 60

SEED_URLS = [
    "https://magicpin.in/Puducherry/White-Town/Restaurant/Bistro-Restaurant/store/34c679/menu",
    "https://magicpin.in/Puducherry/White-Town/Restaurant/The-Spot,-Pondicherry/store/a010ac/menu",
    "https://magicpin.in/Puducherry/White-Town/Restaurant/Dilliwaala6/store/353634/menu",
    "https://magicpin.in/Puducherry/White-Town/Restaurant/Food-Fun/store/34c6a2/menu",
    "https://magicpin.in/Puducherry/Mudaliarpet/Restaurant/Atherai-Veg-Restaurant/store/67c7a5/menu",
]

BOT_NAME = "YatraPulseMenuBot"
HEADERS = {"User-Agent": f"{BOT_NAME}/1.1 (+https://github.com/Sheetalbn/Yatra-Pulse1; hackathon research, low rate)"}
EXTRACTION_VERSION = "crawler-2026.12.18"
# Fill in after a person has read the source's terms: "permitted", "not_permitted" or "unverified".
SOURCE_TERMS = {"magicpin.in": "unverified"}
MIN_KEEP_RATIO = 0.5  # refuse to replace the dataset with less than half of its rows

_robots: dict = {}


def robots_allows(url: str) -> tuple[bool, float]:
    """(allowed, crawl_delay_seconds) for this URL, from the host's robots.txt (cached per host).
    If robots.txt cannot be read, be conservative and skip the host."""
    host = urlparse(url).netloc
    if host not in _robots:
        rp = RobotFileParser()
        try:
            r = requests.get(f"https://{host}/robots.txt", headers=HEADERS, timeout=10)
            if r.status_code == 404:
                rp.parse([])            # no robots.txt: everything allowed
            elif r.status_code == 200:
                rp.parse(r.text.splitlines())
            else:
                rp = None
        except Exception:
            rp = None
        _robots[host] = rp
    rp = _robots[host]
    if rp is None:
        return False, 0.0
    delay = rp.crawl_delay(HEADERS["User-Agent"]) or rp.crawl_delay("*") or 0
    return rp.can_fetch(HEADERS["User-Agent"], url), float(delay)

STORE_LINK_RE = re.compile(r"^/Puducherry/([^/]+)/Restaurant/([^/]+)/store/([a-zA-Z0-9]+)")
STANDALONE_PRICE_RE = re.compile(r"^(?:₹|Rs\.?)?\s*(\d{2,4})(?:\.\d{1,2})?$", re.IGNORECASE)
INLINE_PRICE_RE = re.compile(r"(?:₹|Rs\.?)\s*(\d{2,4})(?:\.\d{1,2})?", re.IGNORECASE)

IGNORE_WORDS = {
    "cost for two", "delivery", "discount", "coupon", "offer", "save",
    "rating", "reviews", "tax", "gst", "packaging", "minimum order",
    "photos", "menu", "overview", "directions", "call", "share", "add"
}


def normalize_menu_url(href: str):
    parsed = urlparse(href)
    if parsed.netloc and "magicpin.in" not in parsed.netloc:
        return None
    match = STORE_LINK_RE.match(parsed.path)
    if not match:
        return None
    zone_slug, shop_slug, store_id = match.groups()
    clean_url = f"https://magicpin.in/Puducherry/{zone_slug}/Restaurant/{shop_slug}/store/{store_id}/menu"
    return clean_url, zone_slug.replace("-", " "), shop_slug.replace("-", " ")


def is_valid_dish(name: str, price: int) -> bool:
    if price < 15 or price > 3500:
        return False
    lower = name.lower().strip()
    if len(lower) < 3 or len(lower) > 85:
        return False
    if not re.search(r"[a-zA-Z]{2,}", lower):
        return False
    if lower in IGNORE_WORDS or any(bad in lower for bad in IGNORE_WORDS):
        return False
    return True


def parse_price(val):
    if isinstance(val, (int, float)):
        return int(round(float(val)))
    if isinstance(val, str):
        m = re.search(r"(\d{2,4})(?:\.\d{1,2})?", val.replace(",", ""))
        if m:
            return int(m.group(1))
    if isinstance(val, dict):
        for k in ("amount", "value", "price", "sellingPrice", "mrp"):
            if k in val:
                res = parse_price(val[k])
                if res:
                    return res
    return None


def extract_from_next_data(soup: BeautifulSoup) -> list:
    script = soup.find("script", id="__NEXT_DATA__")
    if not script or not script.string:
        return []
    try:
        data = json.loads(script.string)
    except Exception:
        return []

    items = []
    seen = set()

    def walk(node):
        if isinstance(node, dict):
            raw_name = (
                node.get("itemName")
                or node.get("dishName")
                or node.get("menuItemName")
                or node.get("name")
            )
            raw_price = None
            for p_key in ("price", "sellingPrice", "finalPrice", "itemPrice", "discountedPrice", "displayPrice", "mrp"):
                if p_key in node:
                    raw_price = parse_price(node.get(p_key))
                    if raw_price is not None:
                        break

            if isinstance(raw_name, str) and raw_price is not None:
                clean_name = re.sub(r"\s+", " ", raw_name).strip(" .-:|•")
                if is_valid_dish(clean_name, raw_price):
                    key = (clean_name.lower(), raw_price)
                    if key not in seen:
                        seen.add(key)
                        items.append({"item_name": clean_name, "price_inr": raw_price})

            for v in node.values():
                walk(v)
        elif isinstance(node, list):
            for elem in node:
                walk(elem)

    walk(data)
    return items


def extract_menu_and_links(html: str):
    soup = BeautifulSoup(html, "html.parser")

    discovered = []
    for anchor in soup.find_all("a", href=True):
        normalized = normalize_menu_url(anchor["href"])
        if normalized:
            discovered.append(normalized)

    items = extract_from_next_data(soup)
    if len(items) >= 2:
        return items, discovered

    for tag in soup(["script", "style", "nav", "footer", "header"]):
        tag.decompose()

    lines = [line.strip() for line in soup.get_text("\n").splitlines() if line.strip()]
    seen_items = set()

    for idx, line in enumerate(lines):
        m_standalone = STANDALONE_PRICE_RE.match(line)
        if m_standalone and idx > 0:
            price = int(m_standalone.group(1))
            dish = re.sub(r"\b(Add|Veg|Non-Veg|Bestseller|Recommended)\b", "", lines[idx - 1], flags=re.I).strip(" .-:|•")
            if is_valid_dish(dish, price) and (dish.lower(), price) not in seen_items:
                seen_items.add((dish.lower(), price))
                items.append({"item_name": dish, "price_inr": price})
            continue

        m_inline = INLINE_PRICE_RE.search(line)
        if m_inline:
            price = int(m_inline.group(1))
            dish = re.sub(r"\b(Add|Veg|Non-Veg|Bestseller|Recommended)\b", "", line[:m_inline.start()], flags=re.I).strip(" .-:|•")
            if is_valid_dish(dish, price) and (dish.lower(), price) not in seen_items:
                seen_items.add((dish.lower(), price))
                items.append({"item_name": dish, "price_inr": price})

    return items, discovered


def save_pdf(shop_name: str, zone: str, url: str, items: list, filepath: str) -> None:
    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()

    pdf.set_font("Helvetica", "B", 15)
    safe_title = shop_name.encode("latin-1", "replace").decode("latin-1")
    pdf.cell(0, 9, f"{safe_title} ({zone}, Puducherry)", new_x="LMARGIN", new_y="NEXT")

    pdf.set_font("Helvetica", "", 9)
    pdf.cell(0, 6, f"Source: {url} | Collected: {date.today()}", new_x="LMARGIN", new_y="NEXT")
    pdf.ln(3)

    pdf.set_font("Helvetica", "B", 10)
    pdf.cell(145, 8, "Menu Item", border=1)
    pdf.cell(45, 8, "Price (INR)", border=1, new_x="LMARGIN", new_y="NEXT")

    pdf.set_font("Helvetica", "", 10)
    for item in items:
        safe_dish = item["item_name"].encode("latin-1", "replace").decode("latin-1")[:70]
        pdf.cell(145, 7, safe_dish, border=1)
        pdf.cell(45, 7, f"Rs. {item['price_inr']}", border=1, new_x="LMARGIN", new_y="NEXT")

    pdf.output(filepath)


def main():
    os.makedirs(OUTPUT_PDF_DIR, exist_ok=True)
    queue = deque()
    visited = set()

    for seed in SEED_URLS:
        norm = normalize_menu_url(seed)
        if norm and norm[0] not in visited:
            visited.add(norm[0])
            queue.append(norm)

    saved_shops = 0
    all_rag_records = []

    while queue and saved_shops < MAX_SHOPS:
        url, zone, shop_name = queue.popleft()
        print(f"[{saved_shops + 1}/{MAX_SHOPS}] Crawling {shop_name} ({zone})...")

        allowed, delay = robots_allows(url)
        if not allowed:
            print("  Skipped: robots.txt does not allow this page (or could not be read).")
            continue

        try:
            resp = requests.get(url, headers=HEADERS, timeout=15)
            if resp.status_code != 200:
                continue
        except Exception as err:
            print(f"  Skipped ({err})")
            continue

        collected_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
        items, new_links = extract_menu_and_links(resp.text)

        for link_tuple in new_links:
            if link_tuple[0] not in visited:
                visited.add(link_tuple[0])
                queue.append(link_tuple)

        if len(items) < 2:
            print("  No itemized prices on this page, moving to next shop.")
            time.sleep(0.8)
            continue

        saved_shops += 1
        slug = re.sub(r"[^a-zA-Z0-9]+", "_", f"{zone}_{shop_name}").strip("_")
        pdf_path = os.path.join(OUTPUT_PDF_DIR, f"{slug}.pdf")
        save_pdf(shop_name, zone, url, items, pdf_path)

        for idx, item in enumerate(items, start=1):
            all_rag_records.append(
                {
                    "doc_id": f"py_{slug.lower()}_{idx}",
                    "city": "Puducherry",
                    "topic": "restaurant_pricing",
                    "shop_name": shop_name,
                    "zone": zone,
                    "item_name": item["item_name"],
                    "price_inr": item["price_inr"],
                    "chunk_text": f"{shop_name} in {zone}, Puducherry charges Rs {item['price_inr']} for {item['item_name']}.",
                    "metadata": {
                        "source_label": f"{shop_name} Public Menu",
                        "source_url": url,
                        "effective_year": 2026,
                        "data_status": "community",
                        # provenance (plan §5.1)
                        "collected_at": collected_at,
                        "collector": BOT_NAME,
                        "extraction_version": EXTRACTION_VERSION,
                        "robots_allowed": True,
                        "usage_rights": SOURCE_TERMS.get(urlparse(url).netloc.removeprefix("www."), "unverified"),
                        "location": f"{zone}, Puducherry",
                    },
                }
            )

        print(f"  Saved {len(items)} items -> {slug}.pdf (Queue: {len(queue)})")
        time.sleep(max(1.2, delay))

    previous = 0
    if os.path.exists(OUTPUT_JSON_FILE):
        try:
            with open(OUTPUT_JSON_FILE, encoding="utf-8") as f:
                previous = len(json.load(f))
        except Exception:
            previous = 0
    if not all_rag_records or len(all_rag_records) < previous * MIN_KEEP_RATIO:
        print(f"\nNot saving: collected {len(all_rag_records)} rows, the current dataset has {previous}. Kept the old file.")
        return
    with open(OUTPUT_JSON_FILE, "w", encoding="utf-8") as f:
        json.dump(all_rag_records, f, indent=2, ensure_ascii=False)

    print(f"\nFinished! Generated {saved_shops} PDFs in ./{OUTPUT_PDF_DIR}/ and {len(all_rag_records)} RAG records.")


if __name__ == "__main__":
    main()