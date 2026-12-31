from datetime import datetime
import re
from typing import Literal
from urllib.parse import urlparse
import uuid

from pydantic import BaseModel, ConfigDict, Field, field_validator

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def validate_email_address(value: str) -> str:
    cleaned = value.strip().lower()
    if len(cleaned) > 255 or not EMAIL_RE.match(cleaned):
        raise ValueError("Enter a valid email address")
    return cleaned

UserRole = Literal["admin", "user"]
AnimeStatus = Literal["watching", "completed", "plan_to_watch", "on_hold", "dropped"]
AccentTheme = Literal["vermilion", "indigo", "gold", "sage", "slate", "plum"]


def validate_safe_cover_url(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if cleaned.startswith("/") and not cleaned.startswith("//"):
        return cleaned
    parsed = urlparse(cleaned)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ValueError("cover_url must be a relative /path or valid http(s):// URL")
    return cleaned


class LoginRequest(BaseModel):
    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return validate_email_address(value)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    display_name: str
    role: UserRole
    created_at: datetime


class UserDirectoryOut(UserOut):
    entry_count: int = 0


class RoleUpdateRequest(BaseModel):
    role: UserRole


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserOut


class AnimeBase(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    japanese_title: str | None = Field(default=None, max_length=200)
    studio: str = Field(min_length=1, max_length=120)
    genre: str = Field(min_length=1, max_length=60)
    release_year: int = Field(ge=1917, le=2100)
    episodes: int = Field(ge=1, le=5000, default=12)
    status: AnimeStatus = "plan_to_watch"
    rating: float | None = Field(default=None, ge=0.0, le=10.0)
    synopsis: str = Field(default="", max_length=2000)
    accent_theme: AccentTheme = "vermilion"
    cover_url: str | None = Field(default=None, max_length=500)

    @field_validator("cover_url")
    @classmethod
    def check_cover_url(cls, value: str | None) -> str | None:
        return validate_safe_cover_url(value)

    @field_validator("title", "studio", "genre")
    @classmethod
    def strip_required(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank")
        return cleaned


class AnimeCreate(AnimeBase):
    pass


class AnimeUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    japanese_title: str | None = Field(default=None, max_length=200)
    studio: str | None = Field(default=None, min_length=1, max_length=120)
    genre: str | None = Field(default=None, min_length=1, max_length=60)
    release_year: int | None = Field(default=None, ge=1917, le=2100)
    episodes: int | None = Field(default=None, ge=1, le=5000)
    status: AnimeStatus | None = None
    rating: float | None = Field(default=None, ge=0.0, le=10.0)
    synopsis: str | None = Field(default=None, max_length=2000)
    accent_theme: AccentTheme | None = None
    cover_url: str | None = Field(default=None, max_length=500)

    @field_validator("cover_url")
    @classmethod
    def check_cover_url(cls, value: str | None) -> str | None:
        return validate_safe_cover_url(value)

    @field_validator("title", "studio", "genre")
    @classmethod
    def strip_optional(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank")
        return cleaned


class AnimeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    japanese_title: str | None
    studio: str
    genre: str
    release_year: int
    episodes: int
    status: AnimeStatus
    rating: float | None
    synopsis: str
    accent_theme: AccentTheme
    cover_url: str | None
    owner_id: uuid.UUID
    owner_name: str = ""
    created_at: datetime
    updated_at: datetime


class AnimeStats(BaseModel):
    total: int
    watching: int
    completed: int
    plan_to_watch: int
    on_hold: int
    dropped: int
    average_rating: float | None
    studios_count: int
    genres: list[str]
