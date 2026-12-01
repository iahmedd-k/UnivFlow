from app.api.endpoints.classroom import router
from app.api.endpoints.assignments import router as assignments_router


def test_assignment_solver_and_automatic_turn_in_routes_are_not_exposed():
    paths = {route.path for route in router.routes}
    assignment_paths = {route.path for route in assignments_router.routes}

    assert "/classroom/assignments/{assignment_id}/turn-in" in paths
    assert "/classroom/gcr-browser/sync-session" in paths
    assert not any(
        marker in path
        for path in paths
        for marker in (
            "/solution/",
            "/claude-browser/",
            "/quick-turn-in",
            "/confirm-turn-in",
            "/auto-turn-in",
        )
    )
    assert "/assignments/ingest" not in assignment_paths
    assert "/assignments/{assignment_id}/schedule-turn-in" not in assignment_paths
    assert "/assignments/auto-approval/config" not in assignment_paths
