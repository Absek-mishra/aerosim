"""
AeroSim — Configuration

Every file path and app-level setting the project needs, gathered in
one place. If a route or a service needs to know WHERE a data file
lives, or what the app's secret key is, it imports it from here instead
of hardcoding it again.
"""

from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent

# Data files
FORMULA_FILE = BASE_DIR / "data" / "formulas.json"
SIM_FILE = BASE_DIR / "data" / "sim_data.json"
LEARN_FILE = BASE_DIR / "data" / "learn_data.json"
ABOUT_FILE = BASE_DIR / "data" / "about_data.json"
FEEDBACK_DB = BASE_DIR / "data" / "feedback.db"

# Flask session secret key.
# Fine for local development. Before deploying this publicly, replace
# with a real secret pulled from an environment variable instead of a
# hardcoded string, e.g.:
#   import os
#   SECRET_KEY = os.environ.get("AEROSIM_SECRET_KEY", "aerosim-dev-secret")
SECRET_KEY = "aerosim-dev-secret"
