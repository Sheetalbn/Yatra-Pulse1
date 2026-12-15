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
