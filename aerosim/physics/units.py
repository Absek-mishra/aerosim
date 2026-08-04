"""Speed unit conversions and relative airflow."""

import math


def kmh_to_ms(speed):
    return speed / 3.6


def ms_to_kmh(speed):
    return speed * 3.6


def relative_airflow_speed_ms(vehicle_speed, wind_speed, wind_direction):
    car_velocity = kmh_to_ms(vehicle_speed)
    wind_velocity = kmh_to_ms(wind_speed)
    wind_component = wind_velocity * math.cos(math.radians(wind_direction))
    return max(car_velocity + wind_component, 0)
