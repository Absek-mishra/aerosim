"""Simulator configuration and simulation API routes."""

from flask import Blueprint, jsonify, request

from aerosim.data_loaders import default_params, load_sim_data
from aerosim.physics import compute_graphs, compute_results
from aerosim.utils import coerce_floats

simulator_bp = Blueprint("simulator", __name__, url_prefix="/api/sim")


@simulator_bp.route("/config")
def sim_config():
    data = load_sim_data()
    return jsonify({
        "parameters": data["parameters"],
        "future_improvements": data.get("future_improvements", []),
    })


@simulator_bp.route("/reset")
def sim_reset():
    data = load_sim_data()
    return jsonify(default_params(data))


@simulator_bp.route("/simulate", methods=["POST"])
def simulate():
    sim_data = load_sim_data()
    constants = sim_data["constants"]
    defaults = default_params(sim_data)

    body = request.get_json(force=True)
    params = {
        **defaults,
        **coerce_floats(body.get("params", {}), defaults),
    }

    results = compute_results(params, constants)
    graphs = compute_graphs(params, constants)

    return jsonify({
        "outputs": results,
        "graphs": graphs,
        "explanation": None,
        "result_summary": [],
    })
