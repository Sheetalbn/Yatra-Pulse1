from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.services.rag import retrieve_context

client = TestClient(app)


def test_unified_app_routes_connected():
    health = client.get("/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    places_resp = client.get("/api/places/")
    assert places_resp.status_code == 200
    places_data = places_resp.json()
    assert places_data["count"] >= 25
    first_place = places_data["items"][0]

    menu_resp = client.get(f"/api/menus/{first_place['place_id']}")
    assert menu_resp.status_code == 200
    menu_data = menu_resp.json()
    assert menu_data["count"] > 0

    sample_dish = menu_data["items"][0]["name"]
    bench_resp = client.get("/api/pricing/benchmark", params={"item": sample_dish})
    assert bench_resp.status_code == 200
    assert bench_resp.json()["sample_count"] >= 1

    rag_chunks = retrieve_context(sample_dish)
    assert len(rag_chunks) >= 1

    openapi_paths = client.get("/openapi.json").json()["paths"]
    assert any("scan-pay" in path for path in openapi_paths)
