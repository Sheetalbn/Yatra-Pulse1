import os
from pathlib import Path

# Tests compare prices against a fixed snapshot of the menus, so the daily menu update
# (which changes how many menus list each dish) cannot break them.
os.environ.setdefault("MENU_DATASET_PATH", str(Path(__file__).parent / "fixtures" / "menus_2026-12-18.json"))
