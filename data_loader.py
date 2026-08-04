"""
AeroSim — Data Loading

Every JSON reference file the app serves (formulas, sim constants,
learn topics, about-page content) gets loaded the exact same way: open
the file, parse it as JSON, return it. Before this file existed, that
same five-line pattern was repeated four separate times in app.py.

_read_json() is the one real piece of logic here; the four load_*()
functions below it are just thin, clearly-named wrappers so the rest of
the app can call load_formulas() instead of remembering which constant
holds the formulas file's path.
"""

import json

from config import FORMULA_FILE, SIM_FILE, LEARN_FILE, ABOUT_FILE


def _read_json(path):
    """Reads and parses one JSON file. Re-reads from disk on every call
    (rather than caching) so edits to the underlying JSON files show up
    without restarting the server."""
    with open(path, "r", encoding="utf-8") as file:
        return json.load(file)


def load_formulas():
    return _read_json(FORMULA_FILE)


def load_sim_data():
    return _read_json(SIM_FILE)


def load_learn_topics():
    return _read_json(LEARN_FILE)


def load_about_data():
    return _read_json(ABOUT_FILE)


def default_params(sim_data):
    """Not file I/O, but small and tightly tied to sim_data's shape, so
    it lives alongside the function that loads sim_data in the first
    place. Pulls out just the default value for every simulator
    parameter, e.g. {'front_wing_angle': 18, 'rear_wing_angle': 22, ...}."""
    return {
        key: value["default"]
        for key, value in sim_data["parameters"].items()
    }
