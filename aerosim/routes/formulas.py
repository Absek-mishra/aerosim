"""Formula library API routes."""

from flask import Blueprint, abort, jsonify, request

from aerosim.data_loaders import load_formulas
from aerosim.utils import filter_by_category, filter_by_query, find_by_id

formulas_bp = Blueprint("formulas", __name__, url_prefix="/api")


@formulas_bp.route("/formulas")
def api_formulas():
    formulas = load_formulas()
    formulas = filter_by_category(formulas, request.args.get("category"))
    formulas = filter_by_query(
        formulas,
        request.args.get("q"),
        ["name", "category", "short_explanation"],
    )
    return jsonify(formulas)


@formulas_bp.route("/formulas/<formula_id>")
def api_formula_detail(formula_id):
    formula = find_by_id(load_formulas(), formula_id)
    if formula is None:
        abort(404)
    return jsonify(formula)


@formulas_bp.route("/categories")
def api_categories():
    formulas = load_formulas()
    categories = {}
    for formula in formulas:
        category = formula["category"]
        categories[category] = categories.get(category, 0) + 1
    return jsonify(categories)
