"""Feedback API routes."""

from datetime import datetime

from flask import Blueprint, jsonify, request

from aerosim.config import FEEDBACK_TYPES
from aerosim.db.feedback import get_feedback_db
from aerosim.utils import EMAIL_PATTERN

feedback_bp = Blueprint("feedback", __name__, url_prefix="/api/feedback")


def _validate_feedback(body):
    name = (body.get("name") or "").strip()
    email = (body.get("email") or "").strip()
    feedback_type = (body.get("type") or "").strip()
    subject = (body.get("subject") or "").strip()
    message = (body.get("message") or "").strip()

    errors = {}

    if feedback_type not in FEEDBACK_TYPES:
        errors["type"] = f"Feedback type must be one of: {', '.join(sorted(FEEDBACK_TYPES))}."

    if not subject:
        errors["subject"] = "Subject is required."
    elif len(subject) > 150:
        errors["subject"] = "Subject must be 150 characters or fewer."

    if not message:
        errors["message"] = "Feedback description is required."
    elif len(message) > 5000:
        errors["message"] = "Feedback description must be 5000 characters or fewer."

    if email and not EMAIL_PATTERN.match(email):
        errors["email"] = "That doesn't look like a valid email address."

    return errors, name, email, feedback_type, subject, message


@feedback_bp.route("/submit", methods=["POST"])
def api_feedback_submit():
    body = request.get_json(force=True, silent=True) or {}
    errors, name, email, feedback_type, subject, message = _validate_feedback(body)

    if errors:
        return jsonify({"success": False, "errors": errors}), 400

    submitted_at = datetime.utcnow().isoformat(timespec="seconds") + "Z"

    connection = get_feedback_db()
    cursor = connection.execute(
        """
        INSERT INTO feedback (name, email, type, subject, message, date, status)
        VALUES (?, ?, ?, ?, ?, ?, 'New')
        """,
        (name or None, email or None, feedback_type, subject, message, submitted_at),
    )
    connection.commit()
    new_id = cursor.lastrowid
    connection.close()

    return jsonify({
        "success": True,
        "feedback_id": new_id,
        "message": (
            "Thank you for your feedback. Your response has been successfully "
            "submitted and will help improve future versions of this simulator."
        ),
    })


@feedback_bp.route("/list")
def api_feedback_list():
    connection = get_feedback_db()
    rows = connection.execute(
        "SELECT * FROM feedback ORDER BY feedback_id DESC"
    ).fetchall()
    connection.close()
    return jsonify([dict(row) for row in rows])
