"""Application configuration and shared constants."""

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

FORMULA_FILE = BASE_DIR / "data" / "formulas.json"
SIM_FILE = BASE_DIR / "data" / "sim_data.json"
LEARN_FILE = BASE_DIR / "data" / "learn_data.json"
ABOUT_FILE = BASE_DIR / "data" / "about_data.json"
FEEDBACK_DB = BASE_DIR / "data" / "feedback.db"

SECRET_KEY = os.environ.get("AEROSIM_SECRET_KEY", "aerosim-dev-secret")

FEEDBACK_TYPES = {"Suggestion", "Bug Report", "Question", "Other"}

LEARN_CATEGORY_ORDER = [
    "Basics of Aerodynamics",
    "Formula One Components",
    "Vehicle Performance",
    "Engineering Principles",
]
