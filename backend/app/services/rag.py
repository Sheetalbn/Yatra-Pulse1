import re
from backend.app.services.menu_store import load_menu_rows


def retrieve_context(query: str, limit: int = 5) -> list[str]:
    tokens = {t for t in re.findall(r"[a-z0-9]+", query.lower()) if len(t) > 2}
    if not tokens:
        return []
    scored: list[tuple[int, str]] = []
    for row in load_menu_rows():
        chunk = str(row.get("chunk_text", "")).strip()
        if not chunk:
            continue
        chunk_tokens = set(re.findall(r"[a-z0-9]+", chunk.lower()))
        overlap = len(tokens & chunk_tokens)
        if overlap > 0:
            scored.append((overlap, chunk))
    scored.sort(key=lambda x: x[0], reverse=True)
    return [chunk for _, chunk in scored[:limit]]


def retrieve_records(query: str, limit: int = 5, place_id: str | None = None) -> list[dict]:
    """Like retrieve_context, but returns the record with its id, source and date so an answer can
    cite them (plan §6.2). Plain keyword overlap for now; PostgreSQL full-text search replaces it when
    the data moves (pgvector only if it measurably helps)."""
    from backend.app.services.menu_store import _slugify, _observed_at  # local import: avoids a cycle
    tokens = {t for t in re.findall(r"[a-z0-9]+", query.lower()) if len(t) > 2}
    if not tokens:
        return []
    scored = []
    for row in load_menu_rows():
        if place_id and _slugify(f"{row.get('zone', 'Puducherry')}_{row.get('shop_name', '')}") != _slugify(place_id):
            continue
        chunk = str(row.get("chunk_text", "")).strip()
        overlap = len(tokens & set(re.findall(r"[a-z0-9]+", chunk.lower())))
        if overlap:
            meta = row.get("metadata") or {}
            scored.append((overlap, {"doc_id": row.get("doc_id"), "text": chunk, "shop_name": row.get("shop_name"),
                                     "item_name": row.get("item_name"), "price_inr": row.get("price_inr"),
                                     "source_url": meta.get("source_url"), "observed_at": _observed_at(row) or None}))
    scored.sort(key=lambda x: x[0], reverse=True)
    return [r for _, r in scored[:limit]]
