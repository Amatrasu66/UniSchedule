"""Domain-scoped Flask Blueprints for the /api/* layer."""
from backend.routes.academic import academic_bp
from backend.routes.auth import auth_bp
from backend.routes.config import config_bp
from backend.routes.faculty import faculty_bp
from backend.routes.import_export import import_export_bp
from backend.routes.locked_blocks import locked_blocks_bp
from backend.routes.specializations import specializations_bp
from backend.routes.timetable import timetable_bp

ALL_BLUEPRINTS = (
    auth_bp,
    config_bp,
    faculty_bp,
    academic_bp,
    import_export_bp,
    timetable_bp,
    locked_blocks_bp,
    specializations_bp,
)


def register_blueprints(app):
    """Register all domain API blueprints on the Flask application."""
    for bp in ALL_BLUEPRINTS:
        app.register_blueprint(bp)
