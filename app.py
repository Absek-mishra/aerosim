"""
AeroSim — Main Flask Application

Includes:
- Dashboard
- Formula Library
- Learning Pages
- Simulator routing
- Formula APIs
- Simulator configuration system

Physics engine and graph generation are added in Part 2.
"""

from pathlib import Path
import json
import re
import sqlite3
from datetime import datetime

from flask import (
    Flask,
    jsonify,
    render_template,
    request,
    abort,
    session
)

from services.physics import (
    compute_results,
    compute_graphs,
    generate_summary,
    generate_explanation,
    build_equation_transparency,
    build_confidence_indicator,
    build_sensitivity_analysis,
    _coerce_floats,
)


# ============================================================
# PATH CONFIGURATION
# ============================================================

BASE_DIR = Path(__file__).resolve().parent

FORMULA_FILE = BASE_DIR / "data" / "formulas.json"
SIM_FILE = BASE_DIR / "data" / "sim_data.json"
LEARN_FILE = BASE_DIR / "data" / "learn_data.json"
ABOUT_FILE = BASE_DIR / "data" / "about_data.json"
FEEDBACK_DB = BASE_DIR / "data" / "feedback.db"


app = Flask(__name__)
app.secret_key = "aerosim-dev-secret"

# ============================================================
# DATA LOADING
# ============================================================

def load_formulas():

    with open(
        FORMULA_FILE,
        "r",
        encoding="utf-8"
    ) as file:

        return json.load(file)



def load_sim_data():

    with open(
        SIM_FILE,
        "r",
        encoding="utf-8"
    ) as file:

        return json.load(file)



def default_params(sim_data):

    return {
        key: value["default"]
        for key, value in sim_data["parameters"].items()
    }

def load_learn_topics():
    with open(LEARN_FILE, "r", encoding="utf-8") as file:
        return json.load(file)



def load_about_data():
    with open(ABOUT_FILE, "r", encoding="utf-8") as file:
        return json.load(file)


FEEDBACK_TYPES = {"Suggestion", "Bug Report", "Question", "Other"}
EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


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


init_feedback_db()



# ============================================================
# WEBSITE ROUTES
# ============================================================


@app.route("/")
def dashboard():

    return render_template(
        "dashboard.html"
    )



@app.route("/formulas")
def formulas():

    return render_template(
        "index.html"
    )



@app.route("/simulator")
def simulator():

    return render_template(
        "sim.html"
    )



@app.route("/learn")
def learn():

    return render_template(
        "learn.html"
    )



@app.route("/feedback")
def feedback():

    return render_template(
        "feedback.html"
    )



@app.route("/about")
def about():
    data = load_about_data()
    return render_template("about.html", data=data)



# ============================================================
# FORMULA LIBRARY API
# ============================================================


@app.route("/api/formulas")
def api_formulas():

    formulas = load_formulas()


    category = request.args.get(
        "category"
    )


    if category:

        formulas = [
            formula
            for formula in formulas
            if formula["category"].lower()
            ==
            category.lower()
        ]



    query = request.args.get(
        "q"
    )


    if query:

        q = query.lower()


        formulas = [

            formula
            for formula in formulas

            if
            q in formula["name"].lower()

            or

            q in formula["category"].lower()

            or

            q in formula.get(
                "short_explanation",
                ""
            ).lower()

        ]


    return jsonify(
        formulas
    )



@app.route(
    "/api/formulas/<formula_id>"
)
def api_formula_detail(
    formula_id
):

    formulas = load_formulas()


    formula = next(

        (
            item
            for item in formulas
            if item["id"] == formula_id
        ),

        None

    )


    if formula is None:

        abort(404)



    return jsonify(
        formula
    )



@app.route(
    "/api/categories"
)
def api_categories():

    formulas = load_formulas()


    categories = {}


    for formula in formulas:

        category = formula["category"]


        categories[category] = (
            categories.get(
                category,
                0
            )
            +
            1
        )


    return jsonify(
        categories
    )



# ============================================================
# LEARN PAGE API
# ============================================================

LEARN_CATEGORY_ORDER = [
    "Basics of Aerodynamics",
    "Formula One Components",
    "Vehicle Performance",
    "Engineering Principles",
]


@app.route("/api/learn/topics")
def api_learn_topics():
    topics = load_learn_topics()

    category = request.args.get("category")
    if category:
        topics = [t for t in topics if t["category"].lower() == category.lower()]

    query = request.args.get("q")
    if query:
        q = query.lower()
        topics = [
            t for t in topics
            if q in t["name"].lower()
            or q in t["category"].lower()
            or q in t.get("intro", "").lower()
        ]

    return jsonify(topics)


@app.route("/api/learn/topics/<topic_id>")
def api_learn_topic_detail(topic_id):
    topics = load_learn_topics()
    topic = next((item for item in topics if item["id"] == topic_id), None)
    if topic is None:
        abort(404)
    return jsonify(topic)


@app.route("/api/learn/categories")
def api_learn_categories():
    topics = load_learn_topics()
    counts = {}
    for t in topics:
        counts[t["category"]] = counts.get(t["category"], 0) + 1
    ordered = [
        {"name": c, "count": counts[c]}
        for c in LEARN_CATEGORY_ORDER if c in counts
    ]
    return jsonify(ordered)


@app.route("/api/learn/progress", methods=["GET"])
def api_learn_progress_get():
    viewed = session.get("viewed_topics", [])
    total = len(load_learn_topics())
    return jsonify({"viewed": len(viewed), "total": total, "viewed_ids": viewed})


@app.route("/api/learn/progress", methods=["POST"])
def api_learn_progress_post():
    body = request.get_json(force=True, silent=True) or {}
    topic_id = body.get("topic_id")
    viewed = session.get("viewed_topics", [])
    if topic_id and topic_id not in viewed:
        viewed.append(topic_id)
        session["viewed_topics"] = viewed
    total = len(load_learn_topics())
    return jsonify({"viewed": len(viewed), "total": total, "viewed_ids": viewed})


# ============================================================
# FEEDBACK API (SQLite)
# ============================================================

@app.route("/api/feedback/submit", methods=["POST"])
def api_feedback_submit():
    body = request.get_json(force=True, silent=True) or {}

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

    if errors:
        return jsonify({"success": False, "errors": errors}), 400

    submitted_at = datetime.utcnow().isoformat(timespec="seconds") + "Z"

    connection = get_feedback_db()
    cursor = connection.execute(
        """
        INSERT INTO feedback (name, email, type, subject, message, date, status)
        VALUES (?, ?, ?, ?, ?, ?, 'New')
        """,
        (name or None, email or None, feedback_type, subject, message, submitted_at)
    )
    connection.commit()
    new_id = cursor.lastrowid
    connection.close()

    return jsonify({
        "success": True,
        "feedback_id": new_id,
        "message": "Thank you for your feedback. Your response has been successfully submitted and will help improve future versions of this simulator."
    })


@app.route("/api/feedback/list")
def api_feedback_list():
    connection = get_feedback_db()
    rows = connection.execute("SELECT * FROM feedback ORDER BY feedback_id DESC").fetchall()
    connection.close()
    return jsonify([dict(row) for row in rows])

# ============================================================
# SIMULATOR CONFIGURATION API
# ============================================================


@app.route(
    "/api/sim/config"
)
def sim_config():

    data = load_sim_data()


    return jsonify({

        "parameters":
            data["parameters"],


        "future_improvements":
            data.get(
                "future_improvements",
                []
            )

    })



@app.route(
    "/api/sim/reset"
)
def sim_reset():

    data = load_sim_data()


    return jsonify(
        default_params(data)
    )






@app.route(
    "/api/sim/simulate",
    methods=["POST"]
)
def simulate():

    sim_data = load_sim_data()

    constants = sim_data["constants"]

    defaults = default_params(sim_data)

    body = request.get_json(
        silent=True
    ) or {}

    incoming_params = body.get("params", {})

    params = {

        **defaults,

        **_coerce_floats(
            incoming_params,
            defaults
        )

    }

    raw_weather = incoming_params.get("weather", "dry")
    params["weather"] = raw_weather if raw_weather in ("dry", "wet") else "dry"

    results = compute_results(
        params,
        constants
    )

    graphs = compute_graphs(
        params,
        constants
    )

    explanation = None
    summary = []

    previous_params_raw = body.get("previous_params")
    changed_param = body.get("changed_param")

    if previous_params_raw:

        previous_params = {

            **defaults,

            **_coerce_floats(
                previous_params_raw,
                defaults
            )

        }

        raw_previous_weather = previous_params_raw.get("weather", "dry")
        previous_params["weather"] = raw_previous_weather if raw_previous_weather in ("dry", "wet") else "dry"

        previous_results = compute_results(
            previous_params,
            constants
        )

        summary = generate_summary(
            previous_results,
            results
        )

        explanation = None
        if changed_param and changed_param in sim_data["parameters"]:
            explanation = generate_explanation(
                changed_param,
                previous_params,
                params,
                sim_data
            )

    equations = build_equation_transparency(
        params,
        constants,
        results
    )

    confidence = build_confidence_indicator(
        params
    )

    sensitivity_target = changed_param if changed_param else "front_wing_angle"

    sensitivity = build_sensitivity_analysis(
        params,
        constants,
        sensitivity_target,
        sim_data["parameters"],
        results
    )

    return jsonify({

        "outputs":
            results,

        "graphs":
            graphs,

        "explanation":
            explanation,

        "result_summary":
            summary,

        "equations":
            equations,

        "confidence":
            confidence,

        "sensitivity":
            sensitivity

    })

# ------------------------------------------------------------
# SERVER START
# ------------------------------------------------------------

if __name__ == "__main__":

    app.run(
        debug=True
    )