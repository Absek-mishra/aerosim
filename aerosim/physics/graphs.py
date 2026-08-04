"""Graph dataset generation for the simulator."""

from aerosim.physics.engine import compute_results


def compute_graphs(params, constants):
    downforce_speed = []
    drag_speed = []

    for speed in range(0, 351, 10):
        test = dict(params)
        test["vehicle_speed"] = speed
        result = compute_results(test, constants)
        downforce_speed.append({"x": speed, "y": result["downforce_n"]})
        drag_speed.append({"x": speed, "y": result["drag_n"]})

    wing_downforce = []
    wing_drag = []

    for angle in range(0, 41, 2):
        test = dict(params)
        test["front_wing_angle"] = angle
        test["rear_wing_angle"] = angle
        result = compute_results(test, constants)
        wing_downforce.append({"x": angle, "y": result["downforce_n"]})
        wing_drag.append({"x": angle, "y": result["drag_n"]})

    return {
        "downforce_vs_speed": downforce_speed,
        "drag_vs_speed": drag_speed,
        "wing_angle_vs_downforce": wing_downforce,
        "wing_angle_vs_drag": wing_drag,
    }
