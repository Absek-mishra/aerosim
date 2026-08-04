"""HTML page routes."""

from flask import Blueprint, render_template

from aerosim.data_loaders import load_about_data

pages_bp = Blueprint("pages", __name__)


@pages_bp.route("/")
def dashboard():
    return render_template("dashboard.html")


@pages_bp.route("/formulas")
def formulas():
    return render_template("index.html")


@pages_bp.route("/simulator")
def simulator():
    return render_template("sim.html")


@pages_bp.route("/learn")
def learn():
    return render_template("learn.html")


@pages_bp.route("/feedback")
def feedback():
    return render_template("feedback.html")


@pages_bp.route("/about")
def about():
    data = load_about_data()
    return render_template("about.html", data=data)
