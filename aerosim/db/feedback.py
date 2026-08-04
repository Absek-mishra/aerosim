"""SQLite feedback storage."""

import sqlite3

from aerosim.config import FEEDBACK_DB


def get_feedback_db():
    connection = sqlite3.connect(FEEDBACK_DB)
    connection.row_factory = sqlite3.Row
    return connection


def init_feedback_db():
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
