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

def build_equation_transparency(params, constants, results):
    """
    Builds the 'show your work' data for the Equation Transparency panel:
    for each output metric, the exact formula plus every variable's REAL
    current value, so the number can be verified by hand, not just trusted.

    Deliberately re-uses relative_airflow_speed_ms() and
    compute_coefficients() — the same functions compute_results() calls
    internally — rather than recomputing the physics a second, separate
    way. That guarantees the numbers shown here can never drift from the
    numbers actually used to produce "outputs".
    """

    front = params["front_wing_angle"]
    rear = params["rear_wing_angle"]
    ride = params["ride_height"]
    speed = params["vehicle_speed"]
    wind = params["wind_speed"]
    direction = params["wind_direction"]

    v_eff = relative_airflow_speed_ms(speed, wind, direction)
    rho = constants["air_density_kg_m3"]
    area = constants["frontal_area_m2"]
    cl, cd = compute_coefficients(front, rear, ride, constants)

    v_eff_r = round(v_eff, 2)
    cl_r = round(cl, 3)
    cd_r = round(cd, 3)

    return {
        "downforce": {
            "formula": "F_d = \u00bd \u00b7 \u03c1 \u00b7 v\u00b2 \u00b7 A \u00b7 C_L",
            "variables": [
                {"symbol": "\u03c1", "label": "Air density", "value": rho, "unit": "kg/m\u00b3"},
                {"symbol": "v", "label": "Relative airflow speed", "value": v_eff_r, "unit": "m/s"},
                {"symbol": "A", "label": "Frontal area", "value": area, "unit": "m\u00b2"},
                {"symbol": "C_L", "label": "Total lift coefficient", "value": cl_r, "unit": "\u2013"},
            ],
            "result_label": "Downforce", "result_value": results["downforce_n"], "result_unit": "N",
        },
        "drag": {
            "formula": "F_D = \u00bd \u00b7 \u03c1 \u00b7 v\u00b2 \u00b7 A \u00b7 C_D",
            "variables": [
                {"symbol": "\u03c1", "label": "Air density", "value": rho, "unit": "kg/m\u00b3"},
                {"symbol": "v", "label": "Relative airflow speed", "value": v_eff_r, "unit": "m/s"},
                {"symbol": "A", "label": "Frontal area", "value": area, "unit": "m\u00b2"},
                {"symbol": "C_D", "label": "Total drag coefficient", "value": cd_r, "unit": "\u2013"},
            ],
            "result_label": "Drag", "result_value": results["drag_n"], "result_unit": "N",
        },
        "lift": {
            "formula": "F_L = \u00bd \u00b7 \u03c1 \u00b7 v\u00b2 \u00b7 A \u00b7 C_L(body)",
            "variables": [
                {"symbol": "\u03c1", "label": "Air density", "value": rho, "unit": "kg/m\u00b3"},
                {"symbol": "v", "label": "Relative airflow speed", "value": v_eff_r, "unit": "m/s"},
                {"symbol": "A", "label": "Frontal area", "value": area, "unit": "m\u00b2"},
                {"symbol": "C_L(body)", "label": "Body lift coefficient", "value": constants["body_lift_coefficient"], "unit": "\u2013"},
            ],
            "result_label": "Lift", "result_value": results["lift_n"], "result_unit": "N",
        },
        "top_speed": {
            "formula": "v_top = \u221b(P / (\u00bd \u00b7 \u03c1 \u00b7 A \u00b7 C_D))",
            "variables": [
                {"symbol": "P", "label": "Engine power", "value": constants["engine_power_watts"], "unit": "W"},
                {"symbol": "\u03c1", "label": "Air density", "value": rho, "unit": "kg/m\u00b3"},
                {"symbol": "A", "label": "Frontal area", "value": area, "unit": "m\u00b2"},
                {"symbol": "C_D", "label": "Total drag coefficient", "value": cd_r, "unit": "\u2013"},
            ],
            "result_label": "Estimated Top Speed", "result_value": results["top_speed_kmh"], "result_unit": "km/h",
        },
        "cornering": {
            "formula": "a_lat = \u03bc \u00b7 (m\u00b7g + F_d) / (m\u00b7g)",
            "variables": [
                {"symbol": "\u03bc", "label": "Tyre friction coefficient", "value": constants["tire_friction_coefficient"], "unit": "\u2013"},
                {"symbol": "m", "label": "Car mass", "value": constants["car_mass_kg"], "unit": "kg"},
                {"symbol": "g", "label": "Gravitational acceleration", "value": constants["gravity_m_s2"], "unit": "m/s\u00b2"},
                {"symbol": "F_d", "label": "Downforce (computed above)", "value": results["downforce_n"], "unit": "N"},
            ],
            "result_label": "Cornering Performance", "result_value": results["cornering_g"], "result_unit": "g",
        },
        "efficiency": {
            "formula": "L/D = F_d / F_D",
            "variables": [
                {"symbol": "F_d", "label": "Downforce", "value": results["downforce_n"], "unit": "N"},
                {"symbol": "F_D", "label": "Drag", "value": results["drag_n"], "unit": "N"},
            ],
            "result_label": "Aerodynamic Efficiency", "result_value": results["efficiency"], "result_unit": "L/D",
        },
    }

def confidence_score_high_risk(value, safe_max, danger_max, floor=15):
    """Full confidence up to safe_max, degrading linearly down to `floor`
    by danger_max. Used for parameters where going TOO HIGH is what makes
    the model's assumptions weaker."""
    if value <= safe_max:
        return 100
    if value >= danger_max:
        return floor
    span = danger_max - safe_max
    progress = (value - safe_max) / span
    return round(100 - progress * (100 - floor))


def confidence_score_low_risk(value, safe_min, danger_min, floor=15):
    """Mirror version: full confidence at/above safe_min, degrading as the
    value drops toward danger_min. Used for parameters where going TOO LOW
    is what makes the model's assumptions weaker."""
    if value >= safe_min:
        return 100
    if value <= danger_min:
        return floor
    span = safe_min - danger_min
    progress = (safe_min - value) / span
    return round(100 - progress * (100 - floor))


def build_confidence_indicator(params):
    """
    Flags when a parameter combination pushes past where this simplified
    model's own assumptions hold up -- NOT a generic 'far from default is
    scary' heuristic. Only 3 of the 6 parameters get a real penalty here,
    because only 3 of them have an actual formula-level reason to:
      - front/rear wing angle: the model's lift/drag coefficients scale
        LINEARLY with angle forever; real wings stall at high angle of
        attack, which this model can't represent.
      - ride height: the model's ground-effect term is smooth and
        continuous; real cars risk a sudden, nonlinear "bottoming out" /
        porpoising failure at very low ride height, which this model
        can't represent either.
    Vehicle speed and wind speed/direction are deliberately NOT flagged --
    nothing in their formulas degrades at the slider's extremes.
    """
    fw_conf = confidence_score_high_risk(params["front_wing_angle"], 28, 40)
    rw_conf = confidence_score_high_risk(params["rear_wing_angle"], 30, 40)
    rh_conf = confidence_score_low_risk(params["ride_height"], 22, 15)

    scores = {
        "front_wing_angle": fw_conf,
        "rear_wing_angle": rw_conf,
        "ride_height": rh_conf,
    }
    overall = min(scores.values())

    reasons = []
    if fw_conf < 100:
        reasons.append("Front wing angle is high enough that a real wing would likely be stalling (losing effectiveness), which this simplified linear model doesn't capture.")
    if rw_conf < 100:
        reasons.append("Rear wing angle is high enough that a real wing would likely be stalling, which this simplified linear model doesn't capture.")
    if rh_conf < 100:
        reasons.append("Ride height is low enough that a real car would risk bottoming out or porpoising -- a sudden, nonlinear effect this smooth formula doesn't model.")
    if not reasons:
        reasons.append("All parameters are within the range where the model's simplifying assumptions (linear wing response, smooth ground effect) hold up reasonably well.")

    return {
        "overall_confidence": overall,
        "scores": scores,
        "reasons": reasons,
        "unaffected_note": "Vehicle speed, wind speed, and wind direction don't reduce confidence at any point on their sliders -- the underlying formulas stay equally valid across their full range.",
    }


def build_sensitivity_analysis(params, constants, target_param, param_meta, baseline_results):
    """
    Computes how much each of the 6 outputs would change if `target_param`
    were nudged away from its current value, holding every other parameter
    exactly where it is -- a classic one-variable-at-a-time sensitivity
    analysis: "how much does THIS specific parameter matter, right now,
    from where I currently am?"

    Two things this deliberately handles correctly rather than naively:

    1. A literal 10% step breaks down when the current value is 0 (10% of
       0 is 0, showing zero sensitivity even though the parameter clearly
       matters once nonzero) -- falls back to 5% of the parameter's own
       slider range instead, whenever the current value is 0.

    2. wind_direction is CIRCULAR (0 deg and 359 deg are nearly the same
       real direction, not opposite ends of a range). Taking "10% of the
       angle's numeric value" is not physically meaningful for it -- 10%
       of 355 deg is a huge 35.5 deg step, while 10% of 5 deg is a tiny
       0.5 deg step, even though 355 deg and 5 deg represent almost the
       same direction. wind_direction therefore always uses a fixed 15
       degree step with wraparound, instead of the percentage-based
       approach used for the other 5 (genuinely linear) parameters.
    """
    if target_param not in params or target_param not in param_meta:
        return None

    meta = param_meta[target_param]
    current_value = params[target_param]
    min_val, max_val = meta["min"], meta["max"]

    if target_param == "wind_direction":
        step = 15
        low_value = (current_value - step) % 360
        high_value = (current_value + step) % 360
    else:
        fallback_step = (max_val - min_val) * 0.05
        step = abs(current_value) * 0.10
        if step < 1e-9:
            step = fallback_step
        low_value = max(min_val, current_value - step)
        high_value = min(max_val, current_value + step)

    def results_with_override(value):
        overridden = dict(params)
        overridden[target_param] = value
        return compute_results(overridden, constants)

    low_results = results_with_override(low_value)
    high_results = results_with_override(high_value)

    output_keys = [
        ("downforce_n", "Downforce", "N"),
        ("drag_n", "Drag", "N"),
        ("lift_n", "Lift", "N"),
        ("top_speed_kmh", "Est. Top Speed", "km/h"),
        ("cornering_g", "Cornering Performance", "g"),
        ("efficiency", "Aerodynamic Efficiency", "L/D"),
    ]

    def pct_change(new_val, old_val):
        if old_val == 0:
            return None
        return round(((new_val - old_val) / abs(old_val)) * 100, 1)

    rows = []
    for key, label, unit in output_keys:
        rows.append({
            "label": label,
            "unit": unit,
            "baseline_value": baseline_results[key],
            "low_value": low_results[key],
            "low_pct": pct_change(low_results[key], baseline_results[key]),
            "high_value": high_results[key],
            "high_pct": pct_change(high_results[key], baseline_results[key]),
        })

    return {
        "parameter": target_param,
        "parameter_label": meta["label"],
        "current_value": current_value,
        "low_value": round(low_value, 2),
        "high_value": round(high_value, 2),
        "rows": rows,
    }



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