from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import sessionmaker, declarative_base
from sqlalchemy.pool import QueuePool
from app.core.config import settings
import logging

logger = logging.getLogger(__name__)

def get_database_url() -> str:
    if settings.database_url:
        if settings.database_url.startswith("postgresql+psycopg://"):
            return settings.database_url
        if settings.database_url.startswith("postgresql://"):
            return settings.database_url.replace("postgresql://", "postgresql+psycopg://", 1)
        return settings.database_url
    if settings.supabase_db_url:
        url = settings.supabase_db_url
        if url.startswith("postgresql+psycopg://"):
            return url
        if url.startswith("postgresql://"):
            return url.replace("postgresql://", "postgresql+psycopg://", 1)
        return url
    
    if settings.is_production:
        raise RuntimeError(
            "DATABASE_URL or SUPABASE_DB_URL must be set in production. "
            "SQLite is not supported for production deployments."
        )
    
    logger.warning("No DATABASE_URL configured, falling back to SQLite for development only")
    return "sqlite:///./uniflow.db"

database_url = get_database_url()

def create_engine_with_fallback(url: str):
    """Create the configured database engine without silently changing databases."""
    if url.startswith("postgresql"):
        engine = create_engine(
            url,
            echo=settings.database_echo,
            pool_size=settings.database_pool_size,
            max_overflow=settings.database_max_overflow,
            pool_timeout=settings.database_pool_timeout_seconds,
            pool_recycle=1800,
            pool_pre_ping=True,
            connect_args={
                "connect_timeout": 10,
                "options": f"-c statement_timeout={settings.database_statement_timeout_ms}",
            },
        )
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
            logger.info("Connected to PostgreSQL database")
        except Exception as conn_err:
            logger.warning(f"PostgreSQL initial ping warning (will retry on demand): {conn_err}")
        return engine
    else:
        if settings.is_production:
            raise RuntimeError("SQLite database is not supported in production")
        if url.startswith("sqlite"):
            sqlite_url = make_url(url)
            if sqlite_url.database not in (None, "", ":memory:"):
                return create_engine(
                    url,
                    echo=settings.database_echo,
                    poolclass=QueuePool,
                    pool_size=settings.database_pool_size,
                    max_overflow=settings.database_max_overflow,
                    pool_timeout=settings.database_pool_timeout_seconds,
                    pool_pre_ping=True,
                    connect_args={"check_same_thread": False},
                )
        return create_engine(
            url,
            echo=settings.database_echo,
            pool_pre_ping=True,
        )

engine = create_engine_with_fallback(database_url)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


def _remove_null_bytes(val):
    """Recursively strip NUL (0x00) characters from strings/containers to satisfy PostgreSQL."""
    if isinstance(val, str):
        return val.replace("\x00", "")
    elif isinstance(val, dict):
        return {_remove_null_bytes(k): _remove_null_bytes(v) for k, v in val.items()}
    elif isinstance(val, list):
        return [_remove_null_bytes(item) for item in val]
    return val


from sqlalchemy import event
from sqlalchemy.orm import Session

@event.listens_for(Session, "before_flush")
def _sanitize_null_bytes_before_flush(session, flush_context, instances):
    """Globally strip NUL bytes from all model attributes before PostgreSQL flush to prevent 0x00 errors."""
    for instance in session.new | session.dirty:
        mapper = getattr(instance, "__mapper__", None)
        if not mapper:
            continue
        for attr in mapper.column_attrs:
            try:
                val = getattr(instance, attr.key, None)
                if isinstance(val, str) and "\x00" in val:
                    setattr(instance, attr.key, val.replace("\x00", ""))
                elif isinstance(val, (dict, list)):
                    cleaned = _remove_null_bytes(val)
                    if cleaned != val:
                        setattr(instance, attr.key, cleaned)
            except Exception:
                pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def init_db():
    if settings.is_production:
        logger.info("Skipping runtime schema creation in production; schema is managed by Alembic.")
        return

    import app.db.models  # noqa: F401
    import app.models.rag_new.conversation  # noqa: F401
    import app.models.rag_new.document  # noqa: F401
    import app.models.rag_new.document_chunk  # noqa: F401
    import app.models.rag_new.message  # noqa: F401
    import app.models.rag_new.message_citation  # noqa: F401
    import app.models.rag_new.user  # noqa: F401
    Base.metadata.create_all(bind=engine)
