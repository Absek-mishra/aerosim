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
# SIMULATOR CONFIGURATION API
# ============================================================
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



# ============================================================
# SIMULATOR ENGINE PLACEHOLDER
#
# The full aerodynamic calculation,
# graphs, airflow visualization data,
# explanations and summaries
# are added in PART 2.
# ============================================================



# ============================================================
# SERVER START
# ============================================================



# ============================================================
# SIMULATOR PHYSICS ENGINE
# ============================================================


import math



# ------------------------------------------------------------
# UNIT CONVERSION
# ------------------------------------------------------------


def kmh_to_ms(speed):

    return speed / 3.6



def ms_to_kmh(speed):

    return speed * 3.6




# ------------------------------------------------------------
# RELATIVE AIRFLOW CALCULATION
# ------------------------------------------------------------


def relative_airflow_speed_ms(
    vehicle_speed,
    wind_speed,
    wind_direction
):

    car_velocity = kmh_to_ms(
        vehicle_speed
    )


    wind_velocity = kmh_to_ms(
        wind_speed
    )


    wind_component = (
        wind_velocity *
        math.cos(
            math.radians(
                wind_direction
            )
        )
    )


    return max(
        car_velocity + wind_component,
        0
    )




# ------------------------------------------------------------
# AERODYNAMIC COEFFICIENTS
# ------------------------------------------------------------


def compute_coefficients(
    front,
    rear,
    ride,
    constants
):


    front_cl = (
        constants["front_wing_cl_per_degree"]
        *
        front
    )


    rear_cl = (
        constants["rear_wing_cl_per_degree"]
        *
        rear
    )


    ground_effect = (

        constants["ground_effect_strength"]

        /

        max(
            ride,
            0.1
        )

    )


    total_cl = (
        front_cl
        +
        rear_cl
        +
        ground_effect
    )



    front_cd = (
        constants["front_wing_cd_per_degree"]
        *
        front
    )


    rear_cd = (
        constants["rear_wing_cd_per_degree"]
        *
        rear
    )



    total_cd = (

        constants["base_drag_coefficient"]

        +

        front_cd

        +

        rear_cd

    )



    return total_cl, total_cd




# ------------------------------------------------------------
# MAIN RESULTS CALCULATION
# ------------------------------------------------------------


def compute_results(
    params,
    constants
):


    front = params["front_wing_angle"]

    rear = params["rear_wing_angle"]

    ride = params["ride_height"]

    speed = params["vehicle_speed"]

    wind = params["wind_speed"]

    direction = params["wind_direction"]



    airflow = relative_airflow_speed_ms(
        speed,
        wind,
        direction
    )



    pressure = (

        0.5

        *

        constants["air_density_kg_m3"]

        *

        airflow ** 2

    )



    cl, cd = compute_coefficients(
        front,
        rear,
        ride,
        constants
    )



    area = constants["frontal_area_m2"]



    downforce = (

        pressure

        *

        area

        *

        cl

    )



    drag = (

        pressure

        *

        area

        *

        cd

    )



    lift = (

        pressure

        *

        area

        *

        constants["body_lift_coefficient"]

    )



    # Top speed calculation

    denominator = (

        0.5

        *

        constants["air_density_kg_m3"]

        *

        area

        *

        cd

    )


    if denominator > 0:

        top_speed = (

            constants["engine_power_watts"]

            /

            denominator

        ) ** (1/3)


    else:

        top_speed = 0



    top_speed_kmh = ms_to_kmh(
        top_speed
    )



    # Cornering

    weight = (

        constants["car_mass_kg"]

        *

        constants["gravity_m_s2"]

    )


    if weight > 0:

        cornering = (

            constants["tire_friction_coefficient"]

            *

            (

                weight

                +

                downforce

            )

            /

            weight

        )


    else:

        cornering = 0




    efficiency = (

        downforce / drag

        if drag > 0

        else 0

    )



    return {


        "relative_airflow_kmh":
            round(
                ms_to_kmh(airflow),
                1
            ),


        "downforce_n":
            round(
                downforce,
                1
            ),


        "drag_n":
            round(
                drag,
                1
            ),


        "lift_n":
            round(
                lift,
                1
            ),


        "top_speed_kmh":
            round(
                top_speed_kmh,
                1
            ),


        "cornering_g":
            round(
                cornering,
                2
            ),


        "efficiency":
            round(
                efficiency,
                2
            )

    }





# ------------------------------------------------------------
# GRAPH GENERATOR
# ------------------------------------------------------------


def compute_graphs(
    params,
    constants
):


    downforce_speed = []

    drag_speed = []


    for speed in range(
        0,
        351,
        10
    ):


        test = dict(params)

        test["vehicle_speed"] = speed


        result = compute_results(
            test,
            constants
        )


        downforce_speed.append({

            "x": speed,

            "y":
                result["downforce_n"]

        })


        drag_speed.append({

            "x": speed,

            "y":
                result["drag_n"]

        })



    wing_downforce = []

    wing_drag = []



    for angle in range(
        0,
        41,
        2
    ):


        test = dict(params)


        test["front_wing_angle"] = angle

        test["rear_wing_angle"] = angle



        result = compute_results(
            test,
            constants
        )



        wing_downforce.append({

            "x": angle,

            "y":
                result["downforce_n"]

        })


        wing_drag.append({

            "x": angle,

            "y":
                result["drag_n"]

        })



    return {


        "downforce_vs_speed":
            downforce_speed,


        "drag_vs_speed":
            drag_speed,


        "wing_angle_vs_downforce":
            wing_downforce,


        "wing_angle_vs_drag":
            wing_drag

    }

# ------------------------------------------------------------
# DIRECTION HELPER (used by both the summary and explanation generators)
# ------------------------------------------------------------

def direction_of_change(
    old_value,
    new_value,
    epsilon=1e-9
):

    if new_value - old_value > epsilon:
        return "increase"

    if old_value - new_value > epsilon:
        return "decrease"

    return "same"


# ------------------------------------------------------------
# RESULT SUMMARY GENERATOR
# ------------------------------------------------------------

def generate_summary(
    previous_results,
    results
):

    checks = [
        ("downforce_n", "Downforce", "Increased", "Decreased"),
        ("drag_n", "Drag", "Increased", "Decreased"),
        ("top_speed_kmh", "Top Speed", "Increased", "Decreased"),
        ("cornering_g", "Cornering Stability", "Improved", "Reduced"),
        ("efficiency", "Aerodynamic Efficiency", "Improved", "Reduced"),
    ]

    summary = []

    for key, label, up_word, down_word in checks:

        direction = direction_of_change(
            previous_results[key],
            results[key]
        )

        if direction == "same":
            continue

        word = up_word if direction == "increase" else down_word

        summary.append({
            "label": label,
            "direction": direction,
            "text": f"{label} {word}"
        })

    return summary

# ------------------------------------------------------------
# EXPLANATION GENERATOR
# ------------------------------------------------------------

def generate_explanation(
    changed_param,
    previous_params,
    params,
    sim_data
):

    if not changed_param:
        return None

    if changed_param not in params or changed_param not in previous_params:
        return None

    direction = direction_of_change(
        previous_params[changed_param],
        params[changed_param]
    )

    if direction == "same":
        return None

    explanations = sim_data.get("explanations", {})

    param_explanations = explanations.get(changed_param)

    if not param_explanations:
        return None

    label = sim_data["parameters"][changed_param]["label"]

    return {
        "parameter": label,
        "direction": direction,
        "text": param_explanations.get(direction)
    }


# ------------------------------------------------------------
# SAFE NUMBER CONVERSION
# ------------------------------------------------------------


def _coerce_floats(
    data,
    defaults
):


    clean = {}


    for key,value in defaults.items():


        try:

            clean[key] = float(
                data.get(
                    key,
                    value
                )
            )


        except:

            clean[key] = value



    return clean
# ------------------------------------------------------------
# SIMULATION API
# ------------------------------------------------------------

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

    params = {

        **defaults,

        **_coerce_floats(
            body.get(
                "params",
                {}
            ),
            defaults
        )

    }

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

        previous_results = compute_results(
            previous_params,
            constants
        )

        summary = generate_summary(
            previous_results,
            results
        )

        explanation = generate_explanation(
            changed_param,
            previous_params,
            params,
            sim_data
        )

    return jsonify({

        "outputs":
            results,

        "graphs":
            graphs,

        "explanation":
            explanation,

        "result_summary":
            summary

    })

# ------------------------------------------------------------
# SERVER START
# ------------------------------------------------------------

if __name__ == "__main__":

    app.run(
        debug=True
    )