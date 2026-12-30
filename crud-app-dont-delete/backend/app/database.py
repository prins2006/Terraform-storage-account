from collections.abc import Generator

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import Settings


class Base(DeclarativeBase):
    pass


def build_engine(settings: Settings):
    url_str = settings.resolved_database_url()
    url = make_url(url_str)
    connect_args: dict[str, str] = {}

    if url.get_backend_name() == "postgresql":
        if "sslmode" not in url.query:
            connect_args["sslmode"] = settings.db_sslmode
        if settings.db_sslrootcert and "sslrootcert" not in url.query:
            connect_args["sslrootcert"] = settings.db_sslrootcert

    return create_engine(
        url_str,
        connect_args=connect_args,
        pool_pre_ping=True,
        pool_recycle=300,
        future=True,
    )


_engine = None
_session_factory = None


def init_db_engine(settings: Settings) -> None:
    global _engine, _session_factory
    _engine = build_engine(settings)
    _session_factory = sessionmaker(bind=_engine, autoflush=False, autocommit=False, expire_on_commit=False)


def get_engine():
    if _engine is None:
        raise RuntimeError("Database engine is not initialized")
    return _engine


def get_session_factory():
    if _session_factory is None:
        raise RuntimeError("Database session factory is not initialized")
    return _session_factory


def create_tables() -> None:
    from app import models  # noqa: F401

    Base.metadata.create_all(bind=get_engine())


def get_db() -> Generator[Session, None, None]:
    db = get_session_factory()()
    try:
        yield db
    finally:
        db.close()


def check_db_connection() -> None:
    with get_engine().connect() as conn:
        conn.execute(text("SELECT 1"))
