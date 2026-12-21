import os
from dotenv import load_dotenv

load_dotenv()

APP_NAME = os.getenv("APP_NAME", "Yatra Pulse API")
MONGODB_URI = os.getenv("MONGODB_URI", "mongodb://localhost:27017")
MONGODB_DATABASE = os.getenv("MONGODB_DATABASE", "yatra_pulse")


def menu_dataset_path() -> str:
    """Menu dataset file. Read at call time so tests can pin a fixed snapshot (tests/conftest.py)
    while the daily menu job keeps updating the real file."""
    return os.getenv("MENU_DATASET_PATH", "puducherry_city_menus.json")
