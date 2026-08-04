"""Learn page API routes."""

from flask import Blueprint, abort, jsonify, request, session

from aerosim.config import LEARN_CATEGORY_ORDER
from aerosim.data_loaders import load_learn_topics
from aerosim.utils import filter_by_category, filter_by_query, find_by_id

learn_bp = Blueprint("learn", __name__, url_prefix="/api/learn")


@learn_bp.route("/topics")
def api_learn_topics():
    topics = load_learn_topics()
    topics = filter_by_category(topics, request.args.get("category"))
    topics = filter_by_query(
        topics,
        request.args.get("q"),
        ["name", "category", "intro"],
    )
    return jsonify(topics)


@learn_bp.route("/topics/<topic_id>")
def api_learn_topic_detail(topic_id):
    topic = find_by_id(load_learn_topics(), topic_id)
    if topic is None:
        abort(404)
    return jsonify(topic)


@learn_bp.route("/categories")
def api_learn_categories():
    topics = load_learn_topics()
    counts = {}
    for topic in topics:
        category = topic["category"]
        counts[category] = counts.get(category, 0) + 1

    ordered = [
        {"name": category, "count": counts[category]}
        for category in LEARN_CATEGORY_ORDER
        if category in counts
    ]
    return jsonify(ordered)


@learn_bp.route("/progress", methods=["GET"])
def api_learn_progress_get():
    viewed = session.get("viewed_topics", [])
    total = len(load_learn_topics())
    return jsonify({
        "viewed": len(viewed),
        "total": total,
        "viewed_ids": viewed,
    })


@learn_bp.route("/progress", methods=["POST"])
def api_learn_progress_post():
    body = request.get_json(force=True, silent=True) or {}
    topic_id = body.get("topic_id")

    viewed = session.get("viewed_topics", [])
    if topic_id and topic_id not in viewed:
        viewed.append(topic_id)
        session["viewed_topics"] = viewed

    total = len(load_learn_topics())
    return jsonify({
        "viewed": len(viewed),
        "total": total,
        "viewed_ids": viewed,
    })
