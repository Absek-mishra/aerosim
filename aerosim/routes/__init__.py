"""Route blueprints."""

from aerosim.routes.feedback import feedback_bp
from aerosim.routes.formulas import formulas_bp
from aerosim.routes.learn import learn_bp
from aerosim.routes.pages import pages_bp
from aerosim.routes.simulator import simulator_bp

ALL_BLUEPRINTS = [
    pages_bp,
    formulas_bp,
    learn_bp,
    feedback_bp,
    simulator_bp,
]

__all__ = ["ALL_BLUEPRINTS"]
