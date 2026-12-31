from contextlib import asynccontextmanager
import uuid

from fastapi import Depends, FastAPI, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.config import get_internal_settings
from app.database import check_db_connection, create_tables, get_db, init_db_engine
from app.repository import (
    create_anime_direct,
    delete_anime_direct,
    get_anime_direct,
    get_anime_stats_direct,
    list_anime_direct,
    update_anime_direct,
)
from app.schemas import AnimeCreate, AnimeOut, AnimeStats, AnimeUpdate
from app.security import CallerContext, get_caller_context, verify_internal_api_key


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings = get_internal_settings()
    init_db_engine(settings)
    create_tables()
    yield


app = FastAPI(
    title="AniVault Internal Service",
    version="1.0.0",
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url=None,
)


@app.get("/health", tags=["Health"])
def health() -> dict[str, str]:
    return {"status": "ok", "service": "internal-service"}


@app.get("/ready", tags=["Health"])
def ready() -> dict[str, str]:
    try:
        check_db_connection()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Database unavailable: {type(exc).__name__}",
        ) from exc
    return {"status": "ready", "service": "internal-service", "database": "connected"}


@app.get(
    "/internal/health",
    dependencies=[Depends(verify_internal_api_key)],
    tags=["Health"],
)
def internal_health() -> dict[str, str]:
    try:
        check_db_connection()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Database unavailable: {type(exc).__name__}",
        ) from exc
    return {"status": "ok", "service": "internal-service", "database": "connected"}


@app.get(
    "/internal/anime/stats",
    response_model=AnimeStats,
    dependencies=[Depends(verify_internal_api_key)],
    tags=["Internal Anime"],
)
def get_stats(db: Session = Depends(get_db)) -> AnimeStats:
    return get_anime_stats_direct(db)


@app.get(
    "/internal/anime",
    response_model=list[AnimeOut],
    dependencies=[Depends(verify_internal_api_key)],
    tags=["Internal Anime"],
)
def list_anime(
    search: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    genre: str | None = Query(default=None),
    owner_id: uuid.UUID | None = Query(default=None),
    sort: str = Query(default="updated_desc"),
    db: Session = Depends(get_db),
) -> list[AnimeOut]:
    return list_anime_direct(
        db,
        search=search,
        status_filter=status_filter,
        genre=genre,
        owner_id=owner_id,
        sort=sort,
    )


@app.get(
    "/internal/anime/{anime_id}",
    response_model=AnimeOut,
    dependencies=[Depends(verify_internal_api_key)],
    tags=["Internal Anime"],
)
def get_anime(anime_id: uuid.UUID, db: Session = Depends(get_db)) -> AnimeOut:
    return get_anime_direct(db, anime_id)


@app.post(
    "/internal/anime",
    response_model=AnimeOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_internal_api_key)],
    tags=["Internal Anime"],
)
def create_anime(
    payload: AnimeCreate,
    caller: CallerContext = Depends(get_caller_context),
    db: Session = Depends(get_db),
) -> AnimeOut:
    return create_anime_direct(db, payload, caller.user_id)


@app.patch(
    "/internal/anime/{anime_id}",
    response_model=AnimeOut,
    dependencies=[Depends(verify_internal_api_key)],
    tags=["Internal Anime"],
)
def update_anime(
    anime_id: uuid.UUID,
    payload: AnimeUpdate,
    caller: CallerContext = Depends(get_caller_context),
    db: Session = Depends(get_db),
) -> AnimeOut:
    return update_anime_direct(db, anime_id, payload, caller.user_id, caller.role)


@app.delete(
    "/internal/anime/{anime_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(verify_internal_api_key)],
    tags=["Internal Anime"],
)
def delete_anime(
    anime_id: uuid.UUID,
    caller: CallerContext = Depends(get_caller_context),
    db: Session = Depends(get_db),
) -> None:
    delete_anime_direct(db, anime_id, caller.user_id, caller.role)
