"""Shared utility helpers."""

import re

EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def filter_by_category(items, category, key="category"):
    if not category:
        return items
    category_lower = category.lower()
    return [
        item for item in items
        if item[key].lower() == category_lower
    ]


def filter_by_query(items, query, search_fields):
    if not query:
        return items
    q = query.lower()
    return [
        item for item in items
        if any(q in item.get(field, "").lower() for field in search_fields)
    ]


def count_by_key(items, key="category"):
    counts = {}
    for item in items:
        value = item[key]
        counts[value] = counts.get(value, 0) + 1
    return counts


def find_by_id(items, item_id, id_key="id"):
    return next((item for item in items if item[id_key] == item_id), None)


def coerce_floats(data, defaults):
    clean = {}
    for key, default_value in defaults.items():
        try:
            clean[key] = float(data.get(key, default_value))
        except (TypeError, ValueError):
            clean[key] = default_value
    return clean
