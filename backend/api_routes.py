"""Backward-compatible facade for the /api/* layer.

All domain routes now live in ``backend/routes/`` as domain-scoped Flask
Blueprints. ``run_scheduler`` remains imported here so existing test suites
that patch ``backend.api_routes.run_scheduler`` continue to work seamlessly.
"""
from flask import request

from backend import errors as error_contract
from backend.auth import invite_supabase_user  # noqa: F401 (monkeypatch target)
from backend.routes import ALL_BLUEPRINTS, register_blueprints
from backend.routes.common import ApiError
from backend.scheduler import run_scheduler  # noqa: F401 (monkeypatch target)


def init_api(app, login_manager):
    """Register all /api/* domain blueprints and unified error handlers."""
    from werkzeug.exceptions import MethodNotAllowed, NotFound

    register_blueprints(app)

    @app.errorhandler(404)
    def _api_aware_not_found(err):
        if (request.path or "").startswith("/api/"):
            return error_contract.error_response(
                code=error_contract.NOT_FOUND,
                message="Not found.", status=404)
        return NotFound()

    @app.errorhandler(405)
    def _api_aware_method_not_allowed(err):
        if (request.path or "").startswith("/api/"):
            return error_contract.error_response(
                code=error_contract.METHOD_NOT_ALLOWED,
                message="Method not allowed.", status=405)
        return MethodNotAllowed()

    @login_manager.unauthorized_handler
    def _api_aware_unauthorized():
        if (request.blueprint in {bp.name for bp in ALL_BLUEPRINTS}) or (request.path or "").startswith("/api/"):
            return error_contract.error_response(
                code=error_contract.AUTH_REQUIRED,
                message="Authentication required.", status=401)
        previous = login_manager.unauthorized_callback
        login_manager.unauthorized_callback = None
        try:
            return login_manager.unauthorized()
        finally:
            login_manager.unauthorized_callback = previous
