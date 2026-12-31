from contextlib import asynccontextmanager
import uuid

from fastapi import Depends, FastAPI, HTTPException, Query, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database import check_db_connection, create_tables, get_db, get_session_factory, init_db_engine
from app.internal_client import InternalServiceClient
from app.models import AnimeEntry, User
from app.repository import (
    create_anime_direct,
    delete_anime_direct,
    get_anime_direct,
    get_anime_stats_direct,
    list_anime_direct,
    seed_initial_data,
    update_anime_direct,
)
from app.schemas import (
    AnimeCreate,
    AnimeOut,
    AnimeStats,
    AnimeUpdate,
    LoginRequest,
    RoleUpdateRequest,
    TokenResponse,
    UserDirectoryOut,
    UserOut,
)
from app.security import create_access_token, get_current_user, require_admin, verify_password


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings = get_settings()
    init_db_engine(settings)
    create_tables()
    with get_session_factory()() as db:
        seed_initial_data(db, settings)
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    application = FastAPI(
        title="AniVault API",
        version="1.0.0",
        lifespan=lifespan,
        docs_url="/docs",
        redoc_url=None,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.parsed_cors_origins(),
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "Accept"],
    )

    return application


app = create_app()


def get_internal_client(settings: Settings = Depends(get_settings)) -> InternalServiceClient:
    return InternalServiceClient(settings)


@app.get("/health", tags=["Health"])
@app.get("/api/health", tags=["Health"])
def health(settings: Settings = Depends(get_settings)) -> dict[str, str | bool]:
    return {
        "status": "ok",
        "service": "backend",
        "mode": settings.service_mode,
        "internal_service_use": settings.internal_service_use,
    }


@app.get("/api/internal/health", tags=["Health"])
def internal_service_health(
    settings: Settings = Depends(get_settings),
    internal_client: InternalServiceClient = Depends(get_internal_client),
) -> dict[str, str | bool]:
    if not settings.internal_service_use:
        return {
            "status": "disabled",
            "service": "internal-service",
            "mode": settings.service_mode,
            "internal_service_use": False,
        }
    try:
        data = internal_client.check_health()
    except HTTPException as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Internal service unhealthy: {exc.detail}",
        ) from exc
    return {
        "status": str(data.get("status", "ok")),
        "service": "internal-service",
        "database": str(data.get("database", "unknown")),
        "mode": settings.service_mode,
        "internal_service_use": True,
    }


@app.get("/ready", tags=["Health"])
@app.get("/api/ready", tags=["Health"])
def ready(
    settings: Settings = Depends(get_settings),
    internal_client: InternalServiceClient = Depends(get_internal_client),
) -> dict[str, str]:
    try:
        check_db_connection()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Database unavailable: {type(exc).__name__}",
        ) from exc

    internal_status = "disabled"
    if settings.internal_service_use:
        try:
            internal_client.check_ready()
        except HTTPException as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"Internal service unavailable: {exc.detail}",
            ) from exc
        internal_status = "connected"

    return {
        "status": "ready",
        "mode": settings.service_mode,
        "database": "connected",
        "internal_service": internal_status,
    }


@app.post("/api/auth/login", response_model=TokenResponse, tags=["Auth"])
def login(
    payload: LoginRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> TokenResponse:
    user = db.execute(select(User).where(User.email == payload.email)).scalar_one_or_none()
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    token, expires_in = create_access_token(user, settings)
    return TokenResponse(
        access_token=token,
        expires_in=expires_in,
        user=UserOut.model_validate(user),
    )


@app.get("/api/auth/me", response_model=UserOut, tags=["Auth"])
def me(current_user: User = Depends(get_current_user)) -> UserOut:
    return UserOut.model_validate(current_user)


@app.get("/api/users", response_model=list[UserDirectoryOut], tags=["Users (Admin)"])
def list_users(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[UserDirectoryOut]:
    stmt = (
        select(User, func.count(AnimeEntry.id).label("entry_count"))
        .outerjoin(AnimeEntry, AnimeEntry.owner_id == User.id)
        .group_by(User.id)
        .order_by(User.created_at.asc())
    )
    rows = db.execute(stmt).all()
    return [
        UserDirectoryOut(
            id=user.id,
            email=user.email,
            display_name=user.display_name,
            role=user.role,  # type: ignore[arg-type]
            created_at=user.created_at,
            entry_count=int(entry_count),
        )
        for user, entry_count in rows
    ]


@app.patch("/api/users/{user_id}/role", response_model=UserOut, tags=["Users (Admin)"])
def update_user_role(
    user_id: uuid.UUID,
    payload: RoleUpdateRequest,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> UserOut:
    if user_id == admin_user.id and payload.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Admins cannot remove their own admin role",
        )
    target = db.get(User, user_id)
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    target.role = payload.role
    db.commit()
    db.refresh(target)
    return UserOut.model_validate(target)


@app.get("/api/anime/stats", response_model=AnimeStats, tags=["Anime"])
def get_stats(
    _: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
    internal_client: InternalServiceClient = Depends(get_internal_client),
) -> AnimeStats:
    if settings.internal_service_use:
        return internal_client.get_stats()
    return get_anime_stats_direct(db)


@app.get("/api/anime", response_model=list[AnimeOut], tags=["Anime"])
def list_anime(
    search: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    genre: str | None = Query(default=None),
    mine: bool = Query(default=False),
    sort: str = Query(default="updated_desc"),
    current_user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
    internal_client: InternalServiceClient = Depends(get_internal_client),
) -> list[AnimeOut]:
    owner_id = current_user.id if mine else None
    if settings.internal_service_use:
        return internal_client.list_anime(
            search=search,
            status_filter=status_filter,
            genre=genre,
            owner_id=owner_id,
            sort=sort,
        )
    return list_anime_direct(
        db,
        search=search,
        status_filter=status_filter,
        genre=genre,
        owner_id=owner_id,
        sort=sort,
    )


@app.get("/api/anime/{anime_id}", response_model=AnimeOut, tags=["Anime"])
def get_anime(
    anime_id: uuid.UUID,
    _: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
    internal_client: InternalServiceClient = Depends(get_internal_client),
) -> AnimeOut:
    if settings.internal_service_use:
        return internal_client.get_anime(anime_id)
    return get_anime_direct(db, anime_id)


@app.post("/api/anime", response_model=AnimeOut, status_code=status.HTTP_201_CREATED, tags=["Anime"])
def create_anime(
    payload: AnimeCreate,
    current_user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
    internal_client: InternalServiceClient = Depends(get_internal_client),
) -> AnimeOut:
    if settings.internal_service_use:
        return internal_client.create_anime(payload, current_user)
    return create_anime_direct(db, payload, current_user.id)


@app.patch("/api/anime/{anime_id}", response_model=AnimeOut, tags=["Anime"])
def update_anime(
    anime_id: uuid.UUID,
    payload: AnimeUpdate,
    current_user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
    internal_client: InternalServiceClient = Depends(get_internal_client),
) -> AnimeOut:
    if settings.internal_service_use:
        return internal_client.update_anime(anime_id, payload, current_user)
    return update_anime_direct(db, anime_id, payload, current_user.id, current_user.role)


@app.delete("/api/anime/{anime_id}", status_code=status.HTTP_204_NO_CONTENT, tags=["Anime"])
def delete_anime(
    anime_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
    internal_client: InternalServiceClient = Depends(get_internal_client),
) -> None:
    if settings.internal_service_use:
        internal_client.delete_anime(anime_id, current_user)
        return
    delete_anime_direct(db, anime_id, current_user.id, current_user.role)
