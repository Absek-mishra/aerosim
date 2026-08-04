"""AeroSim Flask application factory."""

from flask import Flask

from aerosim.config import BASE_DIR, SECRET_KEY
from aerosim.db.feedback import init_feedback_db
from aerosim.routes import ALL_BLUEPRINTS


def create_app():
    app = Flask(
        __name__,
        template_folder=str(BASE_DIR / "templates"),
        static_folder=str(BASE_DIR / "static"),
    )
    app.secret_key = SECRET_KEY

    init_feedback_db()

    for blueprint in ALL_BLUEPRINTS:
        app.register_blueprint(blueprint)

    return app
