from datetime import datetime, timezone
from decimal import Decimal
import uuid

from fastapi import HTTPException, status
from sqlalchemy import asc, desc, func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.config import Settings
from app.models import AnimeEntry, User
from app.schemas import AnimeCreate, AnimeOut, AnimeStats, AnimeUpdate
from app.security import hash_password

SAMPLE_ANIME = [
    {
        "title": "Frieren: Beyond Journey's End",
        "japanese_title": "葬送のフリーレン",
        "studio": "Madhouse",
        "genre": "Fantasy",
        "release_year": 2023,
        "episodes": 28,
        "status": "completed",
        "rating": Decimal("9.4"),
        "accent_theme": "sage",
        "cover_url": "/covers/frieren.jpg",
        "synopsis": "After a ten-year quest to defeat the Demon King, elven mage Frieren embarks on a quiet journey northward to understand human mortality and the memories left behind.",
    },
    {
        "title": "Cowboy Bebop",
        "japanese_title": "カウボーイビバップ",
        "studio": "Sunrise",
        "genre": "Sci-Fi",
        "release_year": 1998,
        "episodes": 26,
        "status": "completed",
        "rating": Decimal("9.1"),
        "accent_theme": "vermilion",
        "cover_url": "/covers/cowboy-bebop.png",
        "synopsis": "A ragtag crew of bounty hunters drifts across a jazz-soaked solar system aboard the Bebop, chasing criminals while outrunning their own pasts.",
    },
    {
        "title": "Monster",
        "japanese_title": "モンスター",
        "studio": "Madhouse",
        "genre": "Thriller",
        "release_year": 2004,
        "episodes": 74,
        "status": "watching",
        "rating": Decimal("9.2"),
        "accent_theme": "slate",
        "cover_url": "/covers/monster.jpg",
        "synopsis": "Neurosurgeon Kenzo Tenma risks his career to save a young boy instead of a prominent politician, unraveling a chilling conspiracy across post-reunification Germany.",
    },
    {
        "title": "Vinland Saga",
        "japanese_title": "ヴィンランド・サガ",
        "studio": "Wit Studio",
        "genre": "Historical",
        "release_year": 2019,
        "episodes": 48,
        "status": "watching",
        "rating": Decimal("8.9"),
        "accent_theme": "gold",
        "cover_url": "/covers/vinland-saga.jpg",
        "synopsis": "Raised on tales of a promised land beyond the sea, young Thorfinn seeks revenge against his father's killer and confronts the true meaning of strength.",
    },
    {
        "title": "Mob Psycho 100",
        "japanese_title": "モブサイコ100",
        "studio": "Bones",
        "genre": "Action",
        "release_year": 2016,
        "episodes": 37,
        "status": "completed",
        "rating": Decimal("8.8"),
        "accent_theme": "plum",
        "cover_url": "/covers/mob-psycho-100.jpg",
        "synopsis": "Shigeo Kageyama suppresses extraordinary psychic power to live an ordinary middle-school life while learning self-worth under a charming con-artist mentor.",
    },
    {
        "title": "Mushishi",
        "japanese_title": "蟲師",
        "studio": "Artland",
        "genre": "Mystery",
        "release_year": 2005,
        "episodes": 26,
        "status": "plan_to_watch",
        "rating": Decimal("9.0"),
        "accent_theme": "indigo",
        "cover_url": "/covers/mushishi.png",
        "synopsis": "Traveling scholar Ginko drifts through misty mountain villages documenting ethereal, primordial lifeforms called Mushi and restoring quiet balance.",
    },
]


def serialize_anime(entry: AnimeEntry) -> AnimeOut:
    return AnimeOut(
        id=entry.id,
        title=entry.title,
        japanese_title=entry.japanese_title,
        studio=entry.studio,
        genre=entry.genre,
        release_year=entry.release_year,
        episodes=entry.episodes,
        status=entry.status,  # type: ignore[arg-type]
        rating=float(entry.rating) if entry.rating is not None else None,
        synopsis=entry.synopsis,
        accent_theme=entry.accent_theme,  # type: ignore[arg-type]
        cover_url=entry.cover_url,
        owner_id=entry.owner_id,
        owner_name=entry.owner.display_name if entry.owner else "",
        created_at=entry.created_at,
        updated_at=entry.updated_at,
    )


def seed_initial_data(db: Session, settings: Settings) -> None:
    admin = db.execute(select(User).where(User.email == settings.admin_email)).scalar_one_or_none()
    if admin is None:
        admin = User(
            email=settings.admin_email,
            display_name=settings.admin_name,
            password_hash=hash_password(settings.admin_password),
            role="admin",
        )
        db.add(admin)
        db.commit()
        db.refresh(admin)
    elif admin.role != "admin":
        admin.role = "admin"
        db.commit()

    if settings.seed_sample_data:
        existing_count = db.execute(select(func.count()).select_from(AnimeEntry)).scalar() or 0
        if existing_count == 0:
            for item in SAMPLE_ANIME:
                db.add(AnimeEntry(**item, owner_id=admin.id))
            db.commit()
        else:
            updated = False
            for item in SAMPLE_ANIME:
                entry = db.execute(
                    select(AnimeEntry).where(AnimeEntry.title == item["title"])
                ).scalar_one_or_none()
                if entry is not None and (
                    not entry.cover_url
                    or entry.cover_url.startswith("https://s4.anilist.co/")
                ):
                    entry.cover_url = item["cover_url"]
                    updated = True
            if updated:
                db.commit()


def get_anime_stats_direct(db: Session) -> AnimeStats:
    rows = db.execute(select(AnimeEntry.status, func.count()).group_by(AnimeEntry.status)).all()
    counts = {row[0]: int(row[1]) for row in rows}
    total = sum(counts.values())
    avg_rating = db.execute(select(func.avg(AnimeEntry.rating))).scalar()
    studios_count = db.execute(select(func.count(func.distinct(AnimeEntry.studio)))).scalar() or 0
    genres = sorted(db.execute(select(func.distinct(AnimeEntry.genre))).scalars().all())

    return AnimeStats(
        total=total,
        watching=counts.get("watching", 0),
        completed=counts.get("completed", 0),
        plan_to_watch=counts.get("plan_to_watch", 0),
        on_hold=counts.get("on_hold", 0),
        dropped=counts.get("dropped", 0),
        average_rating=round(float(avg_rating), 1) if avg_rating is not None else None,
        studios_count=int(studios_count),
        genres=genres,
    )


def list_anime_direct(
    db: Session,
    search: str | None = None,
    status_filter: str | None = None,
    genre: str | None = None,
    owner_id: uuid.UUID | None = None,
    sort: str = "updated_desc",
) -> list[AnimeOut]:
    stmt = select(AnimeEntry).options(joinedload(AnimeEntry.owner))

    if search and search.strip():
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                AnimeEntry.title.ilike(pattern),
                AnimeEntry.japanese_title.ilike(pattern),
                AnimeEntry.studio.ilike(pattern),
                AnimeEntry.genre.ilike(pattern),
            )
        )
    if status_filter:
        stmt = stmt.where(AnimeEntry.status == status_filter)
    if genre:
        stmt = stmt.where(AnimeEntry.genre == genre)
    if owner_id:
        stmt = stmt.where(AnimeEntry.owner_id == owner_id)

    order_map = {
        "updated_desc": desc(AnimeEntry.updated_at),
        "rating_desc": desc(func.coalesce(AnimeEntry.rating, -1)),
        "year_desc": desc(AnimeEntry.release_year),
        "title_asc": asc(func.lower(AnimeEntry.title)),
    }
    stmt = stmt.order_by(order_map.get(sort, desc(AnimeEntry.updated_at)))
    entries = db.execute(stmt).scalars().unique().all()
    return [serialize_anime(entry) for entry in entries]


def get_anime_direct(db: Session, anime_id: uuid.UUID) -> AnimeOut:
    entry = db.execute(
        select(AnimeEntry).options(joinedload(AnimeEntry.owner)).where(AnimeEntry.id == anime_id)
    ).scalar_one_or_none()
    if entry is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Anime entry not found")
    return serialize_anime(entry)


def create_anime_direct(db: Session, payload: AnimeCreate, owner_id: uuid.UUID) -> AnimeOut:
    owner = db.get(User, owner_id)
    if owner is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Owner user not found")

    entry = AnimeEntry(
        title=payload.title,
        japanese_title=payload.japanese_title,
        studio=payload.studio,
        genre=payload.genre,
        release_year=payload.release_year,
        episodes=payload.episodes,
        status=payload.status,
        rating=Decimal(str(round(payload.rating, 1))) if payload.rating is not None else None,
        synopsis=payload.synopsis,
        accent_theme=payload.accent_theme,
        cover_url=payload.cover_url,
        owner_id=owner.id,
    )
    db.add(entry)
    db.commit()
    entry = db.execute(
        select(AnimeEntry).options(joinedload(AnimeEntry.owner)).where(AnimeEntry.id == entry.id)
    ).scalar_one()
    return serialize_anime(entry)


def update_anime_direct(
    db: Session,
    anime_id: uuid.UUID,
    payload: AnimeUpdate,
    actor_id: uuid.UUID,
    actor_role: str,
) -> AnimeOut:
    entry = db.execute(
        select(AnimeEntry).options(joinedload(AnimeEntry.owner)).where(AnimeEntry.id == anime_id)
    ).scalar_one_or_none()
    if entry is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Anime entry not found")

    if entry.owner_id != actor_id and actor_role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only modify your own anime entries",
        )

    updates = payload.model_dump(exclude_unset=True)
    if "rating" in updates:
        updates["rating"] = (
            Decimal(str(round(updates["rating"], 1))) if updates["rating"] is not None else None
        )
    for field, value in updates.items():
        setattr(entry, field, value)
    entry.updated_at = datetime.now(timezone.utc)

    db.commit()
    db.refresh(entry)
    return serialize_anime(entry)


def delete_anime_direct(
    db: Session,
    anime_id: uuid.UUID,
    actor_id: uuid.UUID,
    actor_role: str,
) -> None:
    entry = db.get(AnimeEntry, anime_id)
    if entry is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Anime entry not found")

    if entry.owner_id != actor_id and actor_role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only delete your own anime entries",
        )

    db.delete(entry)
    db.commit()
