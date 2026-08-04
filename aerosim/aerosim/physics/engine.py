"""Core aerodynamic calculations."""

import math

from aerosim.physics.units import ms_to_kmh, relative_airflow_speed_ms


def compute_coefficients(front, rear, ride, constants):
    front_cl = constants["front_wing_cl_per_degree"] * front
    rear_cl = constants["rear_wing_cl_per_degree"] * rear
    ground_effect = constants["ground_effect_strength"] / max(ride, 0.1)
    total_cl = front_cl + rear_cl + ground_effect

    front_cd = constants["front_wing_cd_per_degree"] * front
    rear_cd = constants["rear_wing_cd_per_degree"] * rear
    total_cd = constants["base_drag_coefficient"] + front_cd + rear_cd

    return total_cl, total_cd


def compute_results(params, constants):
    front = params["front_wing_angle"]
    rear = params["rear_wing_angle"]
    ride = params["ride_height"]
    speed = params["vehicle_speed"]
    wind = params["wind_speed"]
    direction = params["wind_direction"]

    airflow = relative_airflow_speed_ms(speed, wind, direction)
    pressure = 0.5 * constants["air_density_kg_m3"] * airflow ** 2
    cl, cd = compute_coefficients(front, rear, ride, constants)
    area = constants["frontal_area_m2"]

    downforce = pressure * area * cl
    drag = pressure * area * cd
    lift = pressure * area * constants["body_lift_coefficient"]

    denominator = 0.5 * constants["air_density_kg_m3"] * area * cd
    top_speed = (constants["engine_power_watts"] / denominator) ** (1 / 3) if denominator > 0 else 0
    top_speed_kmh = ms_to_kmh(top_speed)

    weight = constants["car_mass_kg"] * constants["gravity_m_s2"]
    if weight > 0:
        cornering = constants["tire_friction_coefficient"] * (weight + downforce) / weight
    else:
        cornering = 0

    efficiency = downforce / drag if drag > 0 else 0

    return {
        "relative_airflow_kmh": round(ms_to_kmh(airflow), 1),
        "downforce_n": round(downforce, 1),
        "drag_n": round(drag, 1),
        "lift_n": round(lift, 1),
        "top_speed_kmh": round(top_speed_kmh, 1),
        "cornering_g": round(cornering, 2),
        "efficiency": round(efficiency, 2),
    }
