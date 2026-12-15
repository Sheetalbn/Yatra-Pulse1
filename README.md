# Yatra Pulse - Puducherry Fair-Pricing & Scan-and-Pay Backend

## Architecture
- backend/app/main.py: Unified FastAPI app mounting /api/places, /api/menus, /api/pricing, /api/reports, and /api/scan-pay.
- scan_pay/: Receipt image OCR and overcharge benchmarking (POST /api/scan-pay/analyze).
- puducherry_city_menus.json: Live Puducherry restaurant and menu dataset auto-updated daily at 06:00 IST by n8n.
- tests/: Automated unit and full-app integration tests (pytest).

## Run Locally
pip install -r requirements.txt
uvicorn backend.app.main:app --reload
