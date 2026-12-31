from functools import lru_cache
from urllib.parse import quote_plus

from pydantic import AliasChoices, Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class DatabaseSettingsMixin(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
        populate_by_name=True,
    )

    environment: str = "development"

    database_url: str | None = None
    db_host: str = "localhost"
    db_port: int = 5432
    db_name: str = "anivault"
    db_user: str = "postgres"
    db_password: str = "postgres"
    db_sslmode: str = "prefer"
    db_sslrootcert: str | None = None

    @model_validator(mode="after")
    def validate_db_sslmode(self):
        allowed_ssl = {"disable", "allow", "prefer", "require", "verify-ca", "verify-full"}
        if self.db_sslmode not in allowed_ssl:
            raise ValueError(f"DB_SSLMODE must be one of {sorted(allowed_ssl)}")
        return self

    def resolved_database_url(self) -> str:
        if self.database_url:
            raw = self.database_url.strip()
            if raw.startswith("postgres://"):
                return raw.replace("postgres://", "postgresql+psycopg://", 1)
            if raw.startswith("postgresql://"):
                return raw.replace("postgresql://", "postgresql+psycopg://", 1)
            return raw

        user = quote_plus(self.db_user)
        password = quote_plus(self.db_password)
        return f"postgresql+psycopg://{user}:{password}@{self.db_host}:{self.db_port}/{self.db_name}"


class Settings(DatabaseSettingsMixin):
    app_name: str = "AniVault API"

    jwt_secret_key: str
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60

    admin_email: str
    admin_password: str
    admin_name: str = "Studio Admin"

    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8080"

    internal_service_use: bool = Field(
        default=False,
        validation_alias=AliasChoices("INTERNAL_SERVICE_USE", "internal-service-use"),
    )
    internal_service_url: str | None = None
    internal_service_api_key: str | None = None
    internal_service_timeout_seconds: float = 10.0

    seed_sample_data: bool = True

    @field_validator("jwt_secret_key")
    @classmethod
    def require_jwt_secret(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 16:
            raise ValueError("JWT_SECRET_KEY must be at least 16 characters")
        return cleaned

    @field_validator("admin_email")
    @classmethod
    def normalize_admin_email(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if "@" not in cleaned or len(cleaned) < 5:
            raise ValueError("ADMIN_EMAIL must be a valid email address")
        return cleaned

    @field_validator("admin_password")
    @classmethod
    def require_admin_password(cls, value: str) -> str:
        if len(value) < 8:
            raise ValueError("ADMIN_PASSWORD must be at least 8 characters")
        return value

    @field_validator("cors_origins")
    @classmethod
    def reject_wildcard_cors(cls, value: str) -> str:
        origins = [item.strip().rstrip("/") for item in value.split(",") if item.strip()]
        if "*" in origins:
            raise ValueError(
                "Wildcard '*' is not allowed in CORS_ORIGINS; specify explicit origins"
            )
        return value

    @model_validator(mode="after")
    def validate_internal_mode(self) -> "Settings":
        if self.internal_service_use:
            if not self.internal_service_url or not self.internal_service_url.strip():
                raise ValueError(
                    "INTERNAL_SERVICE_URL is required when INTERNAL_SERVICE_USE=true"
                )
            if not self.internal_service_api_key or not self.internal_service_api_key.strip():
                raise ValueError(
                    "INTERNAL_SERVICE_API_KEY is required when INTERNAL_SERVICE_USE=true"
                )
            self.internal_service_url = self.internal_service_url.strip().rstrip("/")
            self.internal_service_api_key = self.internal_service_api_key.strip()
        return self

    def parsed_cors_origins(self) -> list[str]:
        origins = [item.strip().rstrip("/") for item in self.cors_origins.split(",") if item.strip()]
        if "*" in origins:
            raise ValueError(
                "Wildcard '*' is not allowed in CORS_ORIGINS; specify explicit origins"
            )
        return origins

    @property
    def service_mode(self) -> str:
        return "internal-service" if self.internal_service_use else "solo"


class InternalSettings(DatabaseSettingsMixin):
    app_name: str = "AniVault Internal Service"
    internal_service_api_key: str

    @field_validator("internal_service_api_key")
    @classmethod
    def require_api_key(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("INTERNAL_SERVICE_API_KEY must not be empty")
        return cleaned


@lru_cache
def get_settings() -> Settings:
    return Settings()


@lru_cache
def get_internal_settings() -> InternalSettings:
    return InternalSettings()
