from sqlalchemy.pool import QueuePool

from app.core.config import settings
from app.db.database import create_engine_with_fallback


def test_file_sqlite_engine_reuses_bounded_connections(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "environment", "test")
    monkeypatch.setattr(settings, "database_pool_size", 1)
    monkeypatch.setattr(settings, "database_max_overflow", 0)

    engine = create_engine_with_fallback(f"sqlite:///{tmp_path / 'pool.db'}")
    try:
        assert isinstance(engine.pool, QueuePool)
        assert engine.pool.size() == 1
        assert engine.pool._max_overflow == 0

        with engine.connect() as connection:
            first_connection = connection.connection.driver_connection
        with engine.connect() as connection:
            assert connection.connection.driver_connection is first_connection
    finally:
        engine.dispose()
