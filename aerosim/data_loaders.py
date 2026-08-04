"""JSON data loading helpers."""

import json
from pathlib import Path

from aerosim.config import ABOUT_FILE, FORMULA_FILE, LEARN_FILE, SIM_FILE


def load_json(path: Path):
    with open(path, "r", encoding="utf-8") as file:
        return json.load(file)


def load_formulas():
    return load_json(FORMULA_FILE)


def load_sim_data():
    return load_json(SIM_FILE)


def load_learn_topics():
    return load_json(LEARN_FILE)


def load_about_data():
    return load_json(ABOUT_FILE)


def default_params(sim_data):
    return {
        key: value["default"]
        for key, value in sim_data["parameters"].items()
    }
