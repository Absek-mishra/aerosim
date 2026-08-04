"""
AeroSim — Feedback Database

Everything specific to storing and validating Feedback page submissions:
the SQLite connection, the table schema, and the two constants
(FEEDBACK_TYPES, EMAIL_PATTERN) used to validate a submission before
it's saved.
"""

import re
import sqlite3

from config import FEEDBACK_DB

FEEDBACK_TYPES = {"Suggestion", "Bug Report", "Question", "Other"}
EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def get_feedback_db():
    """Opens a new connection to the feedback database. Rows come back
    as sqlite3.Row objects, so they can be converted straight to a dict
    with dict(row) wherever a route needs JSON-serializable data."""
    connection = sqlite3.connect(FEEDBACK_DB)
    connection.row_factory = sqlite3.Row
    return connection


def init_feedback_db():
    """Creates the feedback table if it doesn't exist yet. Safe to call
    on every app startup -- CREATE TABLE IF NOT EXISTS is a no-op once
    the table is already there."""
    FEEDBACK_DB.parent.mkdir(parents=True, exist_ok=True)
    connection = get_feedback_db()
    connection.execute("""
        CREATE TABLE IF NOT EXISTS feedback (
            feedback_id INTEGER PRIMARY KEY AUTOINCREMENT,
            name        TEXT,
            email       TEXT,
            type        TEXT NOT NULL,
            subject     TEXT NOT NULL,
            message     TEXT NOT NULL,
            date        TEXT NOT NULL,
            status      TEXT NOT NULL DEFAULT 'New'
        )
    """)
    connection.commit()
    connection.close()
