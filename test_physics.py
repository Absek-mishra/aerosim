"""
AeroSim -- Physics Engine Test Suite

Formalizes the checks that were run by hand during development into a
permanent, re-runnable test file -- mirroring AeroPilot's stress_test.py.
Run this yourself, any time, to confirm the physics engine still behaves
exactly as documented:

    python test_physics.py

Every test below prints PASS/FAIL and exits with a non-zero code if
anything fails, so it can also be dropped into a CI pipeline later.
"""

import sys

from services.physics import (
    compute_results,
    compute_coefficients,
    relative_airflow_speed_ms,
    build_equation_transparency,
    build_confidence_indicator,
    build_sensitivity_analysis,
)

CONSTANTS = {
    "air_density_kg_m3": 1.225,
    "frontal_area_m2": 1.5,
    "car_mass_kg": 798,
    "gravity_m_s2": 9.81,
    "engine_power_watts": 750000,
    "tire_friction_coefficient": 1.6,
    "base_drag_coefficient": 0.9,
    "body_lift_coefficient": 0.05,
    "front_wing_cl_per_degree": 0.03,
    "rear_wing_cl_per_degree": 0.05,
    "front_wing_cd_per_degree": 0.006,
    "rear_wing_cd_per_degree": 0.010,
    "ground_effect_strength": 35.0,
}

PARAM_META = {
    "front_wing_angle": {"min": 0, "max": 40, "step": 1, "default": 18, "label": "Front Wing Angle"},
    "rear_wing_angle": {"min": 0, "max": 40, "step": 1, "default": 22, "label": "Rear Wing Angle"},
    "ride_height": {"min": 15, "max": 75, "step": 1, "default": 35, "label": "Ride Height"},
    "vehicle_speed": {"min": 0, "max": 350, "step": 5, "default": 200, "label": "Vehicle Speed"},
    "wind_speed": {"min": 0, "max": 60, "step": 1, "default": 0, "label": "Wind Speed"},
    "wind_direction": {"min": 0, "max": 359, "step": 1, "default": 0, "label": "Wind Direction"},
    "temperature": {"min": -10, "max": 45, "step": 1, "default": 15, "label": "Temperature"},
    "humidity": {"min": 0, "max": 100, "step": 1, "default": 0, "label": "Humidity"},
}

DEFAULT_PARAMS = {
    "front_wing_angle": 18, "rear_wing_angle": 22, "ride_height": 35,
    "vehicle_speed": 200, "wind_speed": 0, "wind_direction": 0,
    "temperature": 15, "humidity": 0,
}

failures = []


def check(name, condition, detail=""):
    status = "PASS" if condition else "FAIL"
    print(f"  [{status}] {name}" + (f" -- {detail}" if detail and not condition else ""))
    if not condition:
        failures.append(name)


# ==========================================================================
# 1. Relative airflow -- headwind adds, tailwind subtracts
# ==========================================================================
print("=== Relative Airflow (headwind/tailwind) ===")
# relative_airflow_speed_ms returns METERS PER SECOND (matching its own
# name) even though vehicle_speed/wind_speed are passed in as km/h --
# converting back to km/h here for comparisons that read naturally.
headwind_kmh = relative_airflow_speed_ms(200, 30, 0) * 3.6    # wind FROM ahead
tailwind_kmh = relative_airflow_speed_ms(200, 30, 180) * 3.6  # wind FROM behind
crosswind_kmh = relative_airflow_speed_ms(200, 30, 90) * 3.6  # pure crosswind

check("Headwind increases relative airflow", headwind_kmh > 200, f"got {headwind_kmh}")
check("Headwind matches hand calculation (200+30=230 km/h)", abs(headwind_kmh - 230) < 0.01, f"got {headwind_kmh}")
check("Tailwind decreases relative airflow", tailwind_kmh < 200, f"got {tailwind_kmh}")
check("Tailwind matches hand calculation (200-30=170 km/h)", abs(tailwind_kmh - 170) < 0.01, f"got {tailwind_kmh}")
check("Crosswind is neutral (no net effect)", abs(crosswind_kmh - 200) < 0.01, f"got {crosswind_kmh}")

# ==========================================================================
# 2. Core outputs sit in a realistic ballpark at default settings
# ==========================================================================
print("\n=== Default Settings Sanity Check ===")
results = compute_results(DEFAULT_PARAMS, CONSTANTS)
check("Downforce is in a realistic F1 ballpark (5,000-10,000 N)",
      5000 <= results["downforce_n"] <= 10000, f"got {results['downforce_n']}")
check("Top speed is realistic for F1 (280-340 km/h)",
      280 <= results["top_speed_kmh"] <= 340, f"got {results['top_speed_kmh']}")
check("Cornering is realistic for F1 (2-6 g)",
      2 <= results["cornering_g"] <= 6, f"got {results['cornering_g']}")
check("Air density at true defaults is exactly 1.225 kg/m^3 (backward compatible)",
      results["air_density_kg_m3"] == 1.225, f"got {results['air_density_kg_m3']}")

# ==========================================================================
# 3. Equation transparency -- the actual point of the feature: does
#    hand-recomputing the formula from the DISPLAYED variables give back
#    the SAME number shown in "outputs"? (Verified for 3 parameter sets
#    during development; formalized here.)
# ==========================================================================
print("\n=== Equation Transparency (displayed variables must match displayed output) ===")
for label, params in [
    ("default", DEFAULT_PARAMS),
    ("high downforce", {"front_wing_angle": 35, "rear_wing_angle": 30, "ride_height": 18, "vehicle_speed": 280, "wind_speed": 20, "wind_direction": 45, "temperature": 15, "humidity": 0}),
    ("low drag", {"front_wing_angle": 0, "rear_wing_angle": 0, "ride_height": 75, "vehicle_speed": 340, "wind_speed": 0, "wind_direction": 0, "temperature": 15, "humidity": 0}),
]:
    r = compute_results(params, CONSTANTS)
    eq = build_equation_transparency(params, CONSTANTS, r)

    df_vars = {v["symbol"]: v["value"] for v in eq["downforce"]["variables"]}
    manual_downforce = 0.5 * df_vars["\u03c1"] * (df_vars["v"] ** 2) * df_vars["A"] * df_vars["C_L"]
    check(f"Downforce ({label}): manual recompute matches displayed output",
          abs(manual_downforce - r["downforce_n"]) < 5,
          f"displayed={r['downforce_n']}, recomputed={manual_downforce:.1f}")

    dr_vars = {v["symbol"]: v["value"] for v in eq["drag"]["variables"]}
    manual_drag = 0.5 * dr_vars["\u03c1"] * (dr_vars["v"] ** 2) * dr_vars["A"] * dr_vars["C_D"]
    check(f"Drag ({label}): manual recompute matches displayed output",
          abs(manual_drag - r["drag_n"]) < 5,
          f"displayed={r['drag_n']}, recomputed={manual_drag:.1f}")

# ==========================================================================
# 4. Confidence indicator -- asymmetric by design: high wing angle is
#    risky, low wing angle isn't; low ride height is risky, high isn't.
# ==========================================================================
print("\n=== Confidence Indicator (asymmetric design) ===")
conf_default = build_confidence_indicator(DEFAULT_PARAMS)
check("Default settings give 100% confidence", conf_default["overall_confidence"] == 100)

conf_extreme = build_confidence_indicator({"front_wing_angle": 40, "rear_wing_angle": 40, "ride_height": 15, "vehicle_speed": 200, "wind_speed": 0, "wind_direction": 0, "temperature": 15, "humidity": 0})
check("Extreme wing angles + min ride height degrades confidence", conf_extreme["overall_confidence"] < 100)

conf_safe_extreme = build_confidence_indicator({"front_wing_angle": 0, "rear_wing_angle": 0, "ride_height": 75, "vehicle_speed": 200, "wind_speed": 0, "wind_direction": 0, "temperature": 15, "humidity": 0})
check("Zero wing angle + max ride height stays 100% (asymmetric, not just 'far from default')",
      conf_safe_extreme["overall_confidence"] == 100)

# ==========================================================================
# 5. Sensitivity analysis -- specifically the wind_direction wraparound
#    fix. This was a REAL bug caught during development (an early version
#    used "10% of the angle value" as the step, which is not physically
#    meaningful for a circular quantity). Locking in the fix here so it
#    can never silently regress.
# ==========================================================================
print("\n=== Sensitivity Analysis (wind_direction wraparound regression test) ===")
for start_deg in [0, 90, 180, 270, 355, 5]:
    p = dict(DEFAULT_PARAMS)
    p["wind_direction"] = start_deg
    r = compute_results(p, CONSTANTS)
    s = build_sensitivity_analysis(p, CONSTANTS, "wind_direction", PARAM_META, r)
    step_low = (start_deg - s["low_value"]) % 360
    step_high = (s["high_value"] - start_deg) % 360
    check(f"wind_direction={start_deg}: consistent ~15deg step both directions",
          abs(step_low - 15) < 0.1 and abs(step_high - 15) < 0.1,
          f"low_step={step_low:.1f}, high_step={step_high:.1f}")

# ==========================================================================
# 6. NEW: Air density (temperature/humidity) actually changes downforce
# ==========================================================================
print("\n=== Air Density (temperature/humidity affects real force output) ===")
hot_params = dict(DEFAULT_PARAMS)
hot_params["temperature"] = 40
hot_params["humidity"] = 80
hot_results = compute_results(hot_params, CONSTANTS)

check("Hot/humid air is less dense than the 1.225 standard baseline",
      hot_results["air_density_kg_m3"] < 1.225, f"got {hot_results['air_density_kg_m3']}")
check("Less dense air means LESS downforce at identical car settings",
      hot_results["downforce_n"] < results["downforce_n"],
      f"hot={hot_results['downforce_n']}, standard={results['downforce_n']}")

cold_params = dict(DEFAULT_PARAMS)
cold_params["temperature"] = -5
cold_params["humidity"] = 5
cold_results = compute_results(cold_params, CONSTANTS)
check("Cold dry air is MORE dense than standard",
      cold_results["air_density_kg_m3"] > 1.225, f"got {cold_results['air_density_kg_m3']}")
check("Denser air means MORE downforce at identical car settings",
      cold_results["downforce_n"] > results["downforce_n"],
      f"cold={cold_results['downforce_n']}, standard={results['downforce_n']}")

# ==========================================================================
# 7. NEW: Weather (wet) reduces cornering grip, does NOT fake an aero effect
# ==========================================================================
print("\n=== Weather (wet track reduces grip, not aerodynamics) ===")
wet_params = dict(DEFAULT_PARAMS)
wet_params["weather"] = "wet"
wet_results = compute_results(wet_params, CONSTANTS)

check("Wet weather reduces cornering performance (less grip)",
      wet_results["cornering_g"] < results["cornering_g"],
      f"wet={wet_results['cornering_g']}, dry={results['cornering_g']}")
check("Wet weather does NOT change downforce (honest -- no fake aero effect)",
      wet_results["downforce_n"] == results["downforce_n"],
      f"wet={wet_results['downforce_n']}, dry={results['downforce_n']}")
check("Wet weather does NOT change drag (honest -- no fake aero effect)",
      wet_results["drag_n"] == results["drag_n"],
      f"wet={wet_results['drag_n']}, dry={results['drag_n']}")
check("Wet grip coefficient matches documented 35% reduction exactly",
      abs(wet_results["tire_grip_coefficient"] - CONSTANTS["tire_friction_coefficient"] * 0.65) < 0.001)

# ==========================================================================
# 8. NEW: Equation transparency shows the SAME weather-adjusted grip value
#    actually used in the real cornering output (not the raw dry constant)
# ==========================================================================
print("\n=== Equation Transparency reflects weather-adjusted values honestly ===")
wet_eq = build_equation_transparency(wet_params, CONSTANTS, wet_results)
mu_shown = [v["value"] for v in wet_eq["cornering"]["variables"] if v["symbol"] == "\u03bc"][0]
check("Equation panel shows the WET-adjusted mu, not the dry constant",
      abs(mu_shown - wet_results["tire_grip_coefficient"]) < 0.001,
      f"shown={mu_shown}, actual={wet_results['tire_grip_coefficient']}")
check("Equation panel's mu is LOWER than the dry constant (1.6)",
      mu_shown < CONSTANTS["tire_friction_coefficient"])

rho_shown = [v["value"] for v in wet_eq["downforce"]["variables"] if v["symbol"] == "\u03c1"][0]
check("Equation panel's rho matches the actual computed air density",
      abs(rho_shown - wet_results["air_density_kg_m3"]) < 0.0001)

# ==========================================================================
# 9. NEW: Sensitivity analysis works for temperature, same as any other
#    numeric parameter (confirms it wasn't accidentally special-cased)
# ==========================================================================
print("\n=== Sensitivity Analysis works for Temperature (new parameter) ===")
temp_sensitivity = build_sensitivity_analysis(DEFAULT_PARAMS, CONSTANTS, "temperature", PARAM_META, results)
check("Sensitivity analysis returns real data for temperature",
      temp_sensitivity is not None and temp_sensitivity["parameter_label"] == "Temperature")

# ==========================================================================
print(f"\n{'='*60}")
if failures:
    print(f"{len(failures)} TEST(S) FAILED:")
    for f in failures:
        print(f"  - {f}")
    sys.exit(1)
else:
    print("ALL TESTS PASSED")
    sys.exit(0)